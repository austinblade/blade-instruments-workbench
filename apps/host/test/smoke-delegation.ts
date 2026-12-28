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

import { foldEvents } from "@workbench/host-api"
import { HostClient, webSocketTransport } from "@workbench/host-client"
import { createPiRuntime } from "@workbench/pi"
import { startFakeModel } from "@workbench/pi/fake-model"
import {
  assertStayedOffline,
  guarded,
  withFakeClaude,
} from "@workbench/pi/offline"
import type { ProcessRunner } from "@workbench/sandbox"

import { startHost } from "../src/start.ts"

/*
 * Delegation on real pi (adr/0013): a Host whose Agents are the pinned pi
 * on a local fake model. A Session's Agent calls the Delegation tool, as
 * pi offers it; the Subagent opens in a Session of its own, isn't offered
 * Delegation, and settles; and its Report comes back to the Agent as a
 * Prompt. The parent's next request and the Subagent's first one race for
 * the model's turns, so both are given the same reply.
 */

const BRIEF = "Map the importer"
/** A line only the scout's instructions have, so its requests are known. */
const INSTRUCTIONS = "Report where things are."
const REPLY = "Noted."

const until = async (check: () => Promise<boolean>, ms = 60_000) => {
  for (const end = Date.now() + ms; Date.now() < end;)
    if (await check()) return
    else await new Promise((done) => setTimeout(done, 100))
  throw new Error("Timed out")
}

export async function delegation(runner: ProcessRunner) {
  const root = realpathSync(
    mkdtempSync(join(tmpdir(), "workbench-delegation-"))
  )
  const home = join(root, "home")
  const project = join(home, "tally")
  const stateDir = join(root, "state")
  const guardLog = join(root, "network.jsonl")
  mkdirSync(project, { recursive: true })
  mkdirSync(join(stateDir, "agents", "scout"), { recursive: true })
  writeFileSync(
    join(stateDir, "agents", "scout", "AGENT.md"),
    `---\nname: scout\ndescription: Maps code.\noffered: delegate\ntools: read, search\n---\n${INSTRUCTIONS}\n`
  )
  const model = await startFakeModel()
  const { runner: offline, children } = guarded(runner, guardLog)
  const runtime = createPiRuntime({
    stateDir,
    runner: offline,
    localModel: {
      baseUrl: model.baseUrl,
      model: "fake",
      thinkingModel: "fake-thinking",
    },
    environment: {
      HOME: home,
      USERPROFILE: home,
      TMPDIR: root,
      PATH: withFakeClaude(process.env.PATH),
    },
  })
  const host = await startHost({
    stateDir,
    home,
    runtime,
    closeRuntime: () => runtime.close(),
    webDir: join(root, "web"),
    version: "smoke",
  })
  const client = new HostClient(webSocketTransport(host.apiUrl))
  try {
    // Its Title would take one of the replies below.
    await client.setNaming(false)
    const id = await client.open(project)
    model.next({
      tool: "delegate",
      args: { subagents: [{ agent: "scout", brief: BRIEF }] },
    })
    for (let turn = 0; turn < 3; turn++) model.next({ text: REPLY })
    await client.prompt(id, "Find the importer, with a scout")

    const log = async () => {
      await client.listSessions()
      const caughtUp = await client.request({
        type: "attach",
        sessionId: id,
        from: { epoch: client.epoch!, sequence: 0 },
      })
      return caughtUp.kind === "replay"
        ? caughtUp.events.map((e) => e.event)
        : []
    }
    await until(async () => {
      const events = await log()
      const last = (type: string) =>
        events.findLastIndex((e) => e.type === type)
      return last("reported") !== -1 && last("run_settled") > last("prompted")
    })
    const events = await log()
    const delegated = events.find((e) => e.type === "delegated")
    assert.ok(delegated?.type === "delegated", "the Agent didn't delegate")
    assert.deepEqual(
      delegated.subagents.map((s) => [s.agent, s.brief]),
      [["scout", BRIEF]]
    )
    const reports = events.filter(
      (e) => e.type === "prompted" && e.text.includes("## scout")
    )
    assert.equal(reports.length, 1, "the Report didn't come back as a Prompt")
    // The Transcript reads them as cards: the Delegation stands in for
    // pi's Tool Call, and the Prompt is the Reports'.
    const kinds = foldEvents(events).items.map((i) =>
      i.kind === "tool_call" ? `tool_call:${i.name}` : i.kind
    )
    assert.ok(kinds.includes("delegation"), `no Delegation card: ${kinds}`)
    assert.ok(!kinds.includes("tool_call:delegate"), "the Tool Call stayed")
    assert.ok(kinds.includes("reports"), `no Report card: ${kinds}`)

    const scout = (await client.listSessions()).find(
      (s) => s.subagent?.delegatedBy === id
    )
    assert.equal(scout?.agent, "scout")
    assert.equal(scout?.subagent?.report?.excerpt, REPLY)
    const asked = (r: { messages: unknown[] }) =>
      JSON.stringify(r.messages).includes(INSTRUCTIONS)
    const chats = model.requests.filter((r) => r.path.endsWith("/completions"))
    const scouts = chats.filter(asked)
    const parents = chats.filter((r) => !asked(r))
    assert.ok(scouts.length > 0, "the Subagent's Agent wasn't asked")
    assert.ok(parents.every((r) => r.tools.includes("delegate")))
    assert.ok(
      scouts.every((r) => !r.tools.includes("delegate")),
      "the Subagent was offered Delegation"
    )
  } finally {
    await client.close()
    await host.close()
    assertStayedOffline(guardLog, children, model.baseUrl)
    await model.close()
    rmSync(root, { recursive: true, force: true })
  }
  console.log(
    "Real pi, on a Host: delegate, a Subagent's Session, its Report as a Prompt passed"
  )
}
