import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { BrowserAsk } from "@workbench/host-api"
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
 * The Browser on real pi (adr/0015): a Session's Agent reads its Page with
 * the tool pi offers it, from a Client that lends a Browser, as Desktop
 * does; and the model gets the Page's text, and its screenshot as an image.
 */

/** A PNG of one pixel. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

export async function browsing(runner: ProcessRunner) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "workbench-browsing-")))
  const home = join(root, "home")
  const project = join(home, "tally")
  const stateDir = join(root, "state")
  const guardLog = join(root, "network.jsonl")
  mkdirSync(project, { recursive: true })
  const model = await startFakeModel()
  const { runner: offline, children } = guarded(runner, guardLog)
  const runtime = createPiRuntime({
    stateDir,
    runner: offline,
    localModel: { baseUrl: model.baseUrl, model: "fake", images: true },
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
  const asks: BrowserAsk[] = []
  try {
    await client.lendBrowser(async (_sessionId, ask) => {
      asks.push(ask)
      return {
        url: "http://localhost:5173/new",
        title: "New entry",
        text: "Nothing entered yet",
        truncated: false,
        console: [],
        controls: [],
        moreControls: 0,
        notes: [],
        screenshot: { mimeType: "image/png", data: PNG },
      }
    })
    const id = await client.open(project)
    model.next({ tool: "browser_read", args: {} })
    model.next({ text: "Seen." })
    await client.prompt(id, "Look at the page")

    const answered = () =>
      model.requests.find((r) =>
        JSON.stringify(r.messages).includes("Nothing entered yet")
      )
    for (const end = Date.now() + 60_000; !answered() && Date.now() < end;)
      await new Promise((done) => setTimeout(done, 100))
    assert.deepEqual(asks, [{ kind: "read", screenshot: true }])
    assert.ok(answered(), "the model didn't get the Page")
    assert.ok(
      JSON.stringify(answered()!.messages).includes(
        `data:image/png;base64,${PNG}`
      ),
      "the model didn't get the screenshot"
    )
  } finally {
    await client.close()
    await host.close()
    assertStayedOffline(guardLog, children, model.baseUrl)
    await model.close()
    rmSync(root, { recursive: true, force: true })
  }
  console.log("Real pi, on a Host: read a page, its screenshot passed")
}
