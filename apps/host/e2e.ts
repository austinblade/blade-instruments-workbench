import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { createPiRuntime } from "@workbench/pi"
import { startFakeModel } from "@workbench/pi/fake-model"
import { assertStayedOffline, guarded } from "@workbench/pi/offline"
import { createProcessRunner } from "@workbench/processes-node"
import { chromium, type Page } from "playwright"

import { startHost } from "./src/start.ts"

/*
 * The end-to-end check: the built Workbench, served by a real Host whose
 * Agents are the pinned pi on a local fake model, used through Chromium as
 * a person does. It signs in, opens a Session, prompts, steers, queues and
 * stops. Like the smoke, it stays on this machine: a synthetic HOME, a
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
const { runner, children } = guarded(createProcessRunner(), guardLog)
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
    PATH: process.env.PATH,
  },
})
const host = await startHost({
  stateDir,
  home,
  runtime,
  closeRuntime: () => runtime.close(),
  webDir: WEB,
  version: "e2e",
})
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
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })

  // Open a Session in the Project.
  await page
    .getByRole("button", { name: /New Session/ })
    .first()
    .click()
  await page.getByRole("textbox", { name: "Project" }).fill("~/dev/tally")
  await page.getByRole("button", { name: "Open Session" }).click()
  const session = page.locator("[data-document=session][data-status]")
  await session.waitFor()

  // Choose the Model that thinks, from the picker, and how hard it thinks.
  await page.locator("[data-model-picker='workbench-local/fake']").waitFor()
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
  await page.locator("[data-thinking-picker]").click()
  await page.locator("[data-thinking-menu] [data-thinking-level=high]").click()
  await page.locator("[data-thinking-picker=high]").waitFor()

  // Prompt it, and steer while the Agent works.
  model.next({ stall: true })
  model.next({ text: "Steered: I'll call it --format." })
  await prompt(page, "Add a --json flag")
  await working(page, "Working")
  await prompt(page, "Call it --format")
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

  // Queue a Prompt while it works, then stop: the Prompt comes back.
  model.next({ stall: true })
  await prompt(page, "Now add a --csv flag")
  await working(page, "Working")
  await page
    .getByRole("textbox", { name: "Prompt" })
    .fill("Also update the README")
  await page.keyboard.press("Alt+Enter")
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
      await page.locator("[aria-label=Conversation] > li").last().textContent()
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
  "End to end on real pi: sign in, open, choose a model, prompt, steer, queue and stop passed"
)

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
