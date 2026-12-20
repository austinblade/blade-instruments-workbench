import assert from "node:assert/strict"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import type { AgentEvent } from "@workbench/agent-runtime"
import type { ProcessRunner } from "@workbench/sandbox"

import { PiRuntime, type PiRuntimeOptions } from "../src/index.ts"
import { startFakeModel } from "./fake-model.ts"

const accounts: PiRuntimeOptions["accounts"] = {
  providers: async () => [],
  signIn: () => {
    throw new Error("Accounts are not part of this smoke")
  },
  signOut: async () => {
    throw new Error("Accounts are not part of this smoke")
  },
  usableBy: async () => {
    throw new Error("Use the real Session's availableProviders")
  },
}

/** Invoked by the test composition in package.json, never by the Host. */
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
  const guard = fileURLToPath(new URL("./net-guard.mjs", import.meta.url))
  const children = new Set<number>()
  const transcripts = new Map<string, string[]>()
  let scenario = "start"
  const runtime = new PiRuntime({
    accounts,
    stateDir,
    log: (line) => {
      if (line.includes("refresh failed") || line.includes("extension failed"))
        console.error(line)
    },
    runner: {
      start(spec) {
        const child = runner.start({
          ...spec,
          args: ["--import", guard, ...spec.args],
          env: { ...spec.env, WORKBENCH_NET_GUARD_LOG: guardLog },
        })
        if (child.pid) children.add(child.pid)
        return child
      },
    },
    environment: {
      HOME: home,
      USERPROFILE: home,
      TMPDIR: root,
      PATH: process.env.PATH,
    },
    localModel: { baseUrl: model.baseUrl, model: "fake" },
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
  })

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
    assert.deepEqual(await runtime.list(), [idle])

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

    scenario = "steer"
    const steer = await runtime.open(directory)
    model.next({ stall: true })
    model.next({ text: "Steered." })
    const steered = untilSettled(steer.id)
    await runtime.prompt(steer.id, "Add a --json flag")
    await until(() =>
      steered.events.some((event) => event.type === "message_text")
    )
    await runtime.prompt(steer.id, "Call it --format")
    model.release()
    assert.ok(textOf(await steered.settled).endsWith("Steered."))
    assert.equal(
      steered.events.filter((event) => event.type === "run_started").length,
      1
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
    const auth = join(stateDir, "agent", "auth.json")
    writeFileSync(
      auth,
      JSON.stringify({
        anthropic: { type: "api_key", key: "synthetic-test-key" },
      }),
      { mode: 0o600 }
    )
    const pids = runtime.pids
    const idleEvents: AgentEvent[] = []
    runtime.events(idle.id, (event) => idleEvents.push(event))
    await runtime.refreshModels()
    assert.ok((await runtime.availableProviders(idle.id)).includes("anthropic"))
    assert.ok(
      !(await runtime.availableProviders(busy.id)).includes("anthropic")
    )
    await runtime.stop(busy.id)
    await refreshed.settled
    await until(async () =>
      (await runtime.availableProviders(busy.id)).includes("anthropic")
    )
    writeFileSync(auth, "{}")
    await runtime.refreshModels()
    assert.ok(
      !(await runtime.availableProviders(busy.id)).includes("anthropic")
    )
    assert.deepEqual(runtime.pids, pids)
    assert.deepEqual(idleEvents, [])
    assert.equal(model.requests.length, 7)
    assert.ok(model.requests.every((request) => request.model === "fake"))
    assert.equal(children.size, 5)

    if (capture) {
      const fixtures = new URL("../fixtures/", import.meta.url)
      mkdirSync(fixtures, { recursive: true })
      for (const [name, lines] of transcripts) {
        if (name !== "refresh")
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
      const attempts = readFileSync(guardLog, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
      for (const pid of children.keys())
        assert.ok(
          attempts.some(
            (attempt) => attempt.pid === pid && attempt.kind === "armed"
          )
        )
      assert.deepEqual(
        attempts.filter(
          (attempt) =>
            attempt.kind !== "armed" &&
            (!attempt.allowed ||
              String(attempt.port) !== new URL(model.baseUrl).port)
        ),
        []
      )
    } finally {
      await model.close()
      rmSync(root, { recursive: true, force: true })
    }
  }
  console.log(
    "Real pi: open, reply, tool, stop, steer, model refresh and clean shutdown passed"
  )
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
