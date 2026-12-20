import assert from "node:assert/strict"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import type { AgentEvent, AgentRuntime } from "@workbench/agent-runtime"
import type { ProcessRunner } from "@workbench/sandbox"

import { createPiRuntime } from "../src/index.ts"
import { LOCAL_PROVIDER } from "../src/launch.ts"
import { startFakeModel } from "./fake-model.ts"
import { assertStayedOffline, guarded } from "./offline.ts"

/** Invoked by the smoke command, never by a serving Host. */
export async function smoke(runner: ProcessRunner, capture = false) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "workbench-pi-")))
  const home = join(root, "home")
  const directory = join(root, "project")
  const stateDir = join(root, "state")
  const guardLog = join(root, "network.jsonl")
  mkdirSync(home)
  mkdirSync(directory)
  writeFileSync(join(directory, "README.md"), "# tally\n")
  const model = await startFakeModel()
  const { runner: guardedRunner, children } = guarded(runner, guardLog)
  const transcripts = new Map<string, string[]>()
  let scenario = "start"
  const options: Parameters<typeof createPiRuntime>[0] = {
    stateDir,
    log: (line) => {
      if (line.includes("refresh failed") || line.includes("extension failed"))
        console.error(line)
    },
    runner: guardedRunner,
    environment: {
      HOME: home,
      USERPROFILE: home,
      TMPDIR: root,
      PATH: process.env.PATH,
    },
    extensions: [fileURLToPath(new URL("./asking.ts", import.meta.url))],
    localModel: {
      baseUrl: model.baseUrl,
      model: "fake",
      thinkingModel: "fake-thinking",
    },
    tap(direction, line) {
      if (!capture) return
      const lines = transcripts.get(scenario) ?? []
      const record = JSON.parse(line)
      lines.push(
        JSON.stringify(
          { from: direction === "to-pi" ? "adapter" : "pi", record },
          (key, value: unknown) => {
            // The system prompt is installation-dependent and isn't translated.
            if (
              value &&
              typeof value === "object" &&
              "role" in value &&
              value.role === "system"
            )
              return { role: "system", content: "<system prompt>" }
            if (
              typeof value === "number" &&
              /timestamp|duration|elapsed/i.test(key)
            )
              return 0
            if (typeof value !== "string") return value
            return value
              .replaceAll(root, "<tmp>")
              .replaceAll(model.baseUrl, "http://127.0.0.1:<port>/v1")
              .replace(
                /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,
                "00000000-0000-4000-8000-000000000000"
              )
              .replace(
                /\d{4}-\d\d-\d\dT\d\d[:_-]\d\d[:_-]\d\d[.-]\d{3}Z/g,
                "2000-01-01T00-00-00.000Z"
              )
          }
        )
      )
      transcripts.set(scenario, lines)
    },
  }
  let runtime = createPiRuntime(options)

  function untilSettled(id: string) {
    const events: AgentEvent[] = []
    const settled = new Promise<AgentEvent[]>((done) => {
      const unsubscribe = runtime.events(id, (event) => {
        events.push(event)
        if (event.type === "run_settled") {
          unsubscribe()
          done(events)
        }
      })
    })
    return { events, settled: bounded(settled) }
  }
  const textOf = (events: AgentEvent[]) =>
    events
      .flatMap((event) => (event.type === "message_text" ? [event.text] : []))
      .join("")

  try {
    const idle = await runtime.open(directory)
    assert.deepEqual(await runtime.list(), [{ id: idle.id, directory }])
    assert.deepEqual(idle.model, {
      providerId: LOCAL_PROVIDER,
      modelId: "fake",
      thinking: "off",
    })

    scenario = "reply"
    const reply = await runtime.open(directory)
    model.next({ text: "Done, I added the flag." })
    const replied = untilSettled(reply.id)
    await runtime.prompt(reply.id, "Add a --json flag")
    const replyEvents = await replied.settled
    assert.equal(replyEvents[0]?.type, "run_started")
    assert.equal(textOf(replyEvents), "Done, I added the flag.")
    assert.ok(
      replyEvents.filter((event) => event.type === "message_text").length > 1
    )

    scenario = "tool"
    const tool = await runtime.open(directory)
    model.next({ tool: "read", args: { path: "README.md" } })
    model.next({ text: "It is tally." })
    const used = untilSettled(tool.id)
    await runtime.prompt(tool.id, "What is this project?")
    const toolEvents = await used.settled
    const start = toolEvents.find((event) => event.type === "tool_call_started")
    const end = toolEvents.find((event) => event.type === "tool_call_ended")
    assert.equal(start?.name, "read")
    assert.equal(start?.target, "README.md")
    assert.equal(end?.toolCallId, start?.toolCallId)
    assert.equal(end?.output, "# tally\n")
    assert.equal(end?.failed, false)
    assert.equal(textOf(toolEvents), "It is tally.")

    scenario = "stop"
    const busy = await runtime.open(directory)
    model.next({ stall: true })
    const stopped = untilSettled(busy.id)
    await runtime.prompt(busy.id, "Add a --json flag")
    await until(() =>
      stopped.events.some((event) => event.type === "message_text")
    )
    await runtime.stop(busy.id)
    assert.equal((await stopped.settled).at(-1)?.type, "run_settled")

    scenario = "ask"
    const asking = await runtime.open(directory)
    model.next({
      tool: "ask",
      args: { title: "Run rm -rf dist?", options: ["Allow once", "Block"] },
    })
    model.next({ text: "Cleared it." })
    const answered = untilSettled(asking.id)
    await runtime.prompt(asking.id, "Clean the build output")
    await until(() =>
      answered.events.some((event) => event.type === "question_asked")
    )
    const question = answered.events.find(
      (event) => event.type === "question_asked"
    )!.question
    assert.equal(question.kind, "choose")
    assert.deepEqual(question.choices, ["Allow once", "Block"])
    await runtime.answer(asking.id, question.id, "Allow once")
    assert.equal(textOf(await answered.settled), "Cleared it.")
    const told = JSON.stringify(model.requests.at(-1)!.messages)
    assert.ok(told.includes("Allow once"), told)

    scenario = "steer"
    const steer = await runtime.open(directory)
    model.next({ stall: true })
    model.next({ text: "Steered." })
    const steered = untilSettled(steer.id)
    await runtime.prompt(steer.id, "Add a --json flag")
    await until(() =>
      steered.events.some((event) => event.type === "message_text")
    )
    await runtime.steer(steer.id, "Call it --format")
    model.release()
    const steerEvents = await steered.settled
    assert.ok(textOf(steerEvents).endsWith("Steered."))
    assert.equal(
      steerEvents.filter((event) => event.type === "run_started").length,
      1
    )
    assert.deepEqual(
      steerEvents.filter((event) => event.type === "steered"),
      [{ type: "steered", text: "Call it --format" }]
    )

    scenario = "unsteer"
    const unsteer = await runtime.open(directory)
    model.next({ stall: true })
    const unsteered = untilSettled(unsteer.id)
    await runtime.prompt(unsteer.id, "Add a --json flag")
    await until(() =>
      unsteered.events.some((event) => event.type === "message_text")
    )
    await runtime.steer(unsteer.id, "First")
    await runtime.steer(unsteer.id, "Second")
    assert.deepEqual(await runtime.takeBackSteers(unsteer.id), [
      "First",
      "Second",
    ])
    await runtime.steer(unsteer.id, "Third")
    await runtime.stop(unsteer.id)
    const unsteerEvents = await unsteered.settled
    assert.ok(!unsteerEvents.some((event) => event.type === "steered"))

    scenario = "model"
    const offered = await bounded(runtime.models())
    assert.deepEqual(
      offered.map((m) => [m.id, m.thinking.includes("high")]),
      [
        ["fake", false],
        ["fake-thinking", true],
      ]
    )
    const thinking = {
      providerId: LOCAL_PROVIDER,
      modelId: "fake-thinking",
      thinking: "high",
    } as const
    const switching = await runtime.open(directory, thinking)
    assert.deepEqual(switching.model, thinking)
    const reported: AgentEvent[] = []
    runtime.events(switching.id, (event) => reported.push(event))
    model.next({ stall: true })
    model.next({ text: "On the other model." })
    const switched = untilSettled(switching.id)
    const before = model.requests.length
    await runtime.prompt(switching.id, "Add a --json flag")
    await until(() =>
      switched.events.some((event) => event.type === "message_text")
    )
    assert.deepEqual(
      await runtime.choose(switching.id, { ...thinking, modelId: "fake" }),
      { ...thinking, modelId: "fake", thinking: "off" }
    )
    await runtime.steer(switching.id, "Use the other model")
    model.release()
    const switchEvents = await switched.settled
    assert.ok(textOf(switchEvents).endsWith("On the other model."))
    assert.equal(
      switchEvents.filter((event) => event.type === "run_started").length,
      1
    )
    assert.deepEqual(
      model.requests.slice(before).map((request) => request.model),
      ["fake-thinking", "fake"]
    )
    await until(() =>
      reported.some((event) => event.type === "usage" && event.usage.cost === 0)
    )

    scenario = "refresh"
    assert.ok(
      !(await runtime.availableProviders(idle.id)).includes("anthropic")
    )
    model.next({ stall: true })
    const refreshed = untilSettled(busy.id)
    await runtime.prompt(busy.id, "Keep working")
    await until(() =>
      refreshed.events.some((event) => event.type === "message_text")
    )
    const pids = runtime.pids
    const idleEvents: AgentEvent[] = []
    runtime.events(idle.id, (event) => idleEvents.push(event))
    const key = "synthetic-test-key"
    const signIn = runtime.signIn(
      "anthropic",
      { method: "api_key", key },
      () => {}
    )
    assert.equal(await bounded(signIn.finished), "signed_in")
    assert.equal(await accountMethod(runtime, key), "api_key")
    assert.ok((await runtime.availableProviders(idle.id)).includes("anthropic"))
    assert.ok(
      !(await runtime.availableProviders(busy.id)).includes("anthropic")
    )
    await runtime.stop(busy.id)
    await refreshed.settled
    await until(async () =>
      (await runtime.availableProviders(busy.id)).includes("anthropic")
    )
    await bounded(runtime.signOut("anthropic"))
    assert.equal(await accountMethod(runtime, key), null)
    assert.ok(
      !(await runtime.availableProviders(busy.id)).includes("anthropic")
    )
    assert.deepEqual(runtime.pids, pids)
    assert.deepEqual(idleEvents, [])
    assert.equal(model.requests.length, 12)
    assert.equal(pids.length, 8)
    assert.equal(children.size, 13)

    // The Host restarts: a new runtime resumes a Session pi wrote, and its
    // Agent remembers it (adr/0010).
    scenario = "resume"
    const exits = await runtime.close()
    assert.ok(
      exits.every((exit) => exit.code === 0),
      JSON.stringify(exits)
    )
    runtime = createPiRuntime(options)
    assert.deepEqual(await runtime.list(), [])
    const resumed = await runtime.resume(reply.id, directory)
    assert.equal(resumed.id, reply.id)
    model.next({ text: "You asked for --json." })
    const recalled = untilSettled(reply.id)
    const asked = model.requests.length
    await runtime.prompt(reply.id, "What did I ask for?")
    assert.equal(textOf(await recalled.settled), "You asked for --json.")
    const remembered = JSON.stringify(model.requests[asked]?.messages)
    assert.ok(remembered.includes("Add a --json flag"), remembered)
    assert.ok(remembered.includes("Done, I added the flag."), remembered)

    if (capture) {
      const fixtures = new URL("../fixtures/", import.meta.url)
      mkdirSync(fixtures, { recursive: true })
      for (const [name, lines] of transcripts) {
        if (name !== "refresh" && name !== "resume")
          writeFileSync(
            new URL(`${name}.jsonl`, fixtures),
            `${lines.join("\n")}\n`
          )
      }
    }
  } finally {
    try {
      const exits = await runtime.close()
      assert.ok(
        exits.every((exit) => exit.code === 0),
        JSON.stringify(exits)
      )
      assertStayedOffline(guardLog, children, model.baseUrl)
    } finally {
      await model.close()
      rmSync(root, { recursive: true, force: true })
    }
  }
  console.log(
    "Real pi: open, reply, tool, stop, a Question, steer, take back steers, choose a model, usage, API-key sign-in, refresh, resume and clean shutdown passed"
  )
}

async function accountMethod(runtime: AgentRuntime, key: string) {
  const providers = await bounded(runtime.providers())
  assert.ok(!JSON.stringify(providers).includes(key))
  return providers.find((provider) => provider.id === "anthropic")?.signedIn
}

async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Timed out waiting for pi")),
          10_000
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

async function until(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 5_000
  while (!(await check())) {
    assert.ok(Date.now() < deadline, "Timed out waiting for pi")
    await new Promise((done) => setTimeout(done, 10))
  }
}
