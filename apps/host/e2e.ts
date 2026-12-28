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

import { createPiRuntime } from "@workbench/pi"
import { startFakeModel } from "@workbench/pi/fake-model"
import {
  assertStayedOffline,
  guarded,
  withFakeClaude,
} from "@workbench/pi/offline"
import { createProcessRunner } from "@workbench/processes-node"
import { chromium, type Page } from "playwright"

import { hostSandbox, sandboxFrom } from "./src/sandbox.ts"
import { startHost } from "./src/start.ts"

/*
 * The end-to-end check: the built Workbench, served by a real Host whose
 * Agents are the pinned pi on a local fake model, used through Chromium as
 * a person does. It signs in, opens a Session, prompts, steers, queues and
 * stops; then restarts the Host, and checks the window gets the Session
 * back and its Agent remembers it (adr/0010). Like the smoke, it stays on this machine: a synthetic HOME, a
 * synthetic API key, and every pi child guarded off the network.
 *
 *   pnpm e2e                          build the Workbench, then check
 *   pnpm e2e --screenshots <folder>   and keep a picture of each stage
 */

const shots = process.argv.includes("--screenshots")
  ? process.argv[process.argv.indexOf("--screenshots") + 1]
  : undefined
const WEB = fileURLToPath(new URL("../web/dist/client", import.meta.url))
const TIMEOUT = 15_000

const root = realpathSync(mkdtempSync(join(tmpdir(), "workbench-e2e-")))
const home = join(root, "home")
const project = join(home, "dev", "tally")
const stateDir = join(root, "state")
const guardLog = join(root, "network.jsonl")
mkdirSync(project, { recursive: true })

const model = await startFakeModel()
// Its Agents run sandboxed when nono can run here, as the Host's do, and
// must where WORKBENCH_SANDBOX=nono says so (adr/0017).
const sandbox = hostSandbox(
  await sandboxFrom(
    { WORKBENCH_SANDBOX: process.env.WORKBENCH_SANDBOX ?? "auto" },
    stateDir
  ),
  { stateDir, home }
)
console.log(
  `e2e: Agents ${sandbox.of(project).state === "sandboxed" ? "sandboxed by nono" : "unsandboxed"}`
)
const { runner, children } = guarded(
  sandbox.runner(createProcessRunner()),
  guardLog
)
/** A Host on the State Dir, its Agents the pinned pi; on `port` if given. */
async function startPiHost(port?: number) {
  const runtime = createPiRuntime({
    stateDir,
    runner,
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
  return startHost({
    stateDir,
    home,
    runtime,
    closeRuntime: () => runtime.close(),
    webDir: WEB,
    port,
    version: "e2e",
    sandbox,
    runner,
  })
}

let host = await startPiHost()
const browser = await chromium.launch()

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(TIMEOUT)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto(host.workbenchUrl)

  // Sign in, as the Set up page asks.
  await page.getByRole("button", { name: "Open Settings" }).click()
  await page
    .getByRole("listitem")
    .filter({ has: page.getByText("Anthropic", { exact: true }) })
    .getByRole("button", { name: "API key" })
    .click()
  await page.getByRole("textbox", { name: "API key" }).fill("synthetic-e2e-key")
  await page.getByRole("button", { name: "Save" }).click()
  await page.getByRole("button", { name: "Save" }).waitFor({ state: "hidden" })
  // Off, no Run's end asks the model for a guess or a Title, until the end.
  await turn(page, "settings-suggest-prompt", false)
  await turn(page, "settings-name-sessions", false)
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })

  // Choose the Project on the front door via the folder browser.
  await page.locator("[data-project-chip]").click()
  await page.getByRole("button", { name: /Add a Project…/ }).click()
  await page.locator('[data-folder="dev"]').click()
  await page.locator('[data-folder="tally"]').click()
  await page.getByRole("button", { name: "Use this folder" }).click()

  // Choose the Model that thinks, from the picker, and how hard it thinks.
  await page.locator("[data-model-picker]").waitFor()
  await page.locator("[data-model-picker]").click()
  await page
    .locator("[data-model-menu] [data-provider='workbench-local']")
    .click()
  await shot(page, "0-model-picker")
  await page
    .locator("[role=menu] [data-model='workbench-local/fake-thinking']")
    .click()
  await page
    .locator("[data-model-picker='workbench-local/fake-thinking']")
    .waitFor()
  // The Thinking Level is a row in the same menu, which stays open for it.
  // Choosing the Model closed the menu: open it again once it has.
  await page.locator("[data-model-menu]").waitFor({ state: "detached" })
  await page.locator("[data-model-picker]").click()
  await page.locator("[data-model-menu] [data-thinking-level=high]").click()
  await page
    .locator(
      "[data-model-picker='workbench-local/fake-thinking'][data-thinking=high]"
    )
    .waitFor()
  await page.keyboard.press("Escape")
  await page.locator("[data-model-menu]").waitFor({ state: "hidden" })

  // Prompt it, and steer while the Agent works (Alt+Enter steers).
  model.next({ stall: true })
  model.next({ text: "Steered: I'll call it --format." })
  await prompt(page, "Add a --json flag")
  await working(page, "Working")
  await page.getByRole("textbox", { name: "Prompt" }).fill("Call it --format")
  await page.keyboard.press("Alt+Enter")
  await waiting(page, "steer", "Call it --format")
  await shot(page, "1-steer-waiting")
  model.release()
  await settled(page)
  await page
    .locator("[data-item=prompt][data-steered]")
    .getByText("Call it --format")
    .waitFor()
  await page.getByText("Steered: I'll call it --format.").waitFor()
  await page.locator("[data-usage] [data-cost]").getByText("$0.00").waitFor()
  await shot(page, "2-steered")

  // Queue a Prompt while it works (Enter queues automatically), then stop:
  // the Prompt comes back.
  model.next({ stall: true })
  await prompt(page, "Now add a --csv flag")
  await working(page, "Working")
  await prompt(page, "Also update the README")
  await waiting(page, "queue", "Also update the README")
  await shot(page, "3-queued")
  await page.keyboard.press("Escape")
  await settled(page)
  assert.equal(
    await page.getByRole("textbox", { name: "Prompt" }).inputValue(),
    "Also update the README"
  )
  assert.equal(
    (
      await page
        .locator(
          "[aria-label=Conversation] > [data-slot=message-scroller-item]"
        )
        .last()
        .textContent()
    )?.trim(),
    "Stopped"
  )
  await shot(page, "4-stopped")

  // The model saw the Prompt, the steer and the second Prompt; never the
  // queued one.
  assert.equal(model.requests.length, 3)
  assert.ok(model.requests.every((r) => r.model === "fake-thinking"))
  assert.ok(!JSON.stringify(model.requests).includes("Also update the README"))
  assert.ok(
    JSON.stringify(model.requests[1]?.messages).includes("Call it --format")
  )

  // The Host restarts on the same port while the Agent works, as a code
  // change makes it. The window gets the Session back, its Run cut off,
  // and pi resumes it remembering it all.
  model.next({ stall: true })
  await prompt(page, "Keep going")
  await working(page, "Working")
  await host.close()
  host = await startPiHost(Number(new URL(host.origin).port))
  await settled(page)
  await page
    .locator("[aria-label=Conversation] > [data-slot=message-scroller-item]")
    .last()
    .getByText("Interrupted")
    .waitFor()
  await page.getByRole("link", { name: /Add a --json flag/ }).waitFor()
  await page
    .locator("[data-model-picker='workbench-local/fake-thinking']")
    .waitFor()
  model.next({ text: "You asked for a --json flag." })
  await prompt(page, "What did I ask for?")
  await page.getByText("You asked for a --json flag.").waitFor()
  await settled(page)
  await shot(page, "5-resumed")
  // The reply is a Message of its own, not more of an earlier one.
  assert.equal(
    await page
      .locator("[data-item=message] [data-markdown]")
      .first()
      .textContent(),
    "Working"
  )
  const resumed = model.requests.at(-1)!
  assert.equal(model.requests.length, 5)
  assert.equal(resumed.model, "fake-thinking")
  assert.ok(JSON.stringify(resumed.messages).includes("Add a --json flag"))
  assert.ok(JSON.stringify(resumed.messages).includes("Call it --format"))
  assert.ok(JSON.stringify(resumed.messages).includes("Keep going"))

  const report = join(project, "report.md")
  writeFileSync(report, "# Test report\n")
  writeFileSync(
    join(project, "report.html"),
    '<!doctype html><html><body><h1>HTML report</h1><script>document.body.dataset.ready = "yes"</script></body></html>'
  )
  const opening = model.requests.length
  model.next({ tool: "open_viewer", args: { path: "report.md" } })
  model.next({ tool: "open_viewer", args: { path: "report.html" } })
  model.next({ text: "Opened both reports." })
  await prompt(page, "Open the report beside the conversation")
  const viewer = page.locator("[data-viewer]:visible")
  const htmlFrame = viewer.frameLocator('[data-viewer-frame="report.html"]')
  await htmlFrame
    .getByRole("heading", { name: "HTML report", exact: true })
    .waitFor()
  await htmlFrame.locator('body[data-ready="yes"]').waitFor()
  await page.getByRole("tab", { name: "report.md", exact: true }).click()
  await viewer
    .getByRole("heading", { name: "Test report", exact: true })
    .waitFor()
  await page.getByText("Opened both reports.", { exact: true }).waitFor()
  assert.ok(model.requests[opening]?.tools.includes("open_viewer"))
  assert.ok(
    JSON.stringify(model.requests[opening + 1]?.messages).includes(
      "Opened report.md in the Viewer."
    )
  )
  await settled(page)
  await shot(page, "6-viewer")

  const heading = viewer.getByRole("heading", { name: "Test report" })
  await heading.click()
  await heading.selectText()
  await page.keyboard.insertText("Saved from Preview")
  await viewer.getByRole("heading", { name: "Saved from Preview" }).waitFor()
  await viewer.getByText("Saved", { exact: true }).waitFor()
  assert.equal(readFileSync(report, "utf8").trimEnd(), "# Saved from Preview")
  await viewer.getByRole("button", { name: "Source", exact: true }).click()
  await viewer
    .getByRole("textbox", { name: "Source editor" })
    .fill("# Saved from Source\n")
  await viewer.getByText("Saved", { exact: true }).waitFor()
  assert.equal(readFileSync(report, "utf8").trimEnd(), "# Saved from Source")
  await shot(page, "7-viewer-source")
  await viewer.getByRole("button", { name: "Preview", exact: true }).click()
  await viewer.getByRole("heading", { name: "Saved from Source" }).waitFor()

  // Suggest a next Prompt, on again: the model's guess, asked once the Run
  // settles, is the empty Composer's to offer, and Tab takes it.
  await page.getByRole("button", { name: "Settings", exact: true }).click()
  await turn(page, "settings-suggest-prompt", true)
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  const guessing = model.requests.length
  model.next({ text: "Done, both flags are in." })
  model.next({ text: "run the tests" })
  await prompt(page, "Check both flags")
  await page.getByText("Done, both flags are in.").waitFor()
  await settled(page)
  const field = page.getByRole("textbox", { name: "Prompt" })
  await page.locator('[data-suggested="run the tests"]').waitFor()
  assert.equal(model.requests.length, guessing + 2)
  await shot(page, "8-suggested")
  await field.press("Tab")
  assert.equal(await field.inputValue(), "run the tests")

  // Name Sessions automatically, on again: the model's Title names the
  // Session in the Rail. Without a guess, it is the Run's only extra.
  await page.getByRole("button", { name: "Settings", exact: true }).click()
  await turn(page, "settings-suggest-prompt", false)
  await turn(page, "settings-name-sessions", true)
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  const titling = model.requests.length
  model.next({ text: "All tests pass." })
  model.next({ text: "Export flags for tally" })
  await prompt(page, "run the tests")
  await page.getByText("Export flags for tally").first().waitFor()
  assert.equal(model.requests.length, titling + 2)
  await shot(page, "9-titled")
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await host.close()
  try {
    assertStayedOffline(guardLog, children, model.baseUrl)
  } finally {
    await model.close()
    rmSync(root, { recursive: true, force: true })
  }
}
console.log(
  "End to end on real pi: sign in, open, choose a model, prompt, steer, queue, stop, restart the Host, resume, open the Viewer, autosave edits from Preview and Source, a Suggested Prompt and a Title passed"
)

/** Turn the switch labelled by `id` in Settings › General on or off. */
async function turn(page: Page, id: string, on: boolean) {
  await page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "General" })
    .click()
  const toggle = page.locator(`[aria-labelledby="${id}"]`)
  await toggle.and(page.locator(":not([disabled])")).waitFor()
  if ((await toggle.getAttribute("aria-checked")) !== String(on))
    await toggle.click()
  await page
    .locator(`[aria-labelledby="${id}"][aria-checked="${on}"]`)
    .waitFor()
}

async function prompt(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Prompt" }).fill(text)
  await page.keyboard.press("Enter")
}

/** The Session is working, and the Agent has written `text`. */
async function working(page: Page, text: string) {
  await page.locator("[data-document=session][data-status=working]").waitFor()
  await page.locator("[data-item=message]").getByText(text).last().waitFor()
}

async function settled(page: Page) {
  await page.locator("[data-document=session][data-status=idle]").waitFor()
}

/** The Prompt `text` is listed above the Composer, waiting as `how`. */
async function waiting(page: Page, how: "steer" | "queue", text: string) {
  await page.locator(`[data-waiting=${how}][data-text="${text}"]`).waitFor()
}

async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: join(shots, `${name}.png`) })
}
