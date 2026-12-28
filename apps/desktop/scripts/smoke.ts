// `pnpm --filter @workbench/desktop smoke`: launch Desktop through
// Playwright's Electron driver and check the window it opens. Needs the
// Workbench built (`pnpm build`) and a display. On a temporary State Dir and
// Electron user data, so it neither adopts your Host nor leaves one running:
// the Host Desktop starts outlives it (adr/0001), so it is stopped here.
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { _electron as electron } from "playwright"

const APP = fileURLToPath(new URL("..", import.meta.url))
const ROOT = mkdtempSync(join(tmpdir(), "workbench-smoke-"))
const STATE_DIR = join(ROOT, "state")
const checks: [string, boolean][] = []
const check = (name: string, ok: boolean) => checks.push([name, ok])

// Run by an Agent in the Workbench, this would make Electron plain Node.
const { ELECTRON_RUN_AS_NODE: _, ...inherited } = process.env
const desktop = await electron.launch({
  args: [APP, `--user-data-dir=${join(ROOT, "user-data")}`],
  env: { ...inherited, WORKBENCH_STATE_DIR: STATE_DIR },
})
try {
  const page = await desktop.firstWindow()
  await page.getByText("Ask an Agent to do something").waitFor()
  const origin = new URL(page.url()).origin
  check(`loads the Workbench from the Host at ${origin}`, true)
  check("is on 127.0.0.1", origin.startsWith("http://127.0.0.1:"))
  // In the page, as strings: this script has no DOM types.
  const inPage = (code: string) => page.evaluate<boolean>(code)
  check(
    "lends the Desktop Bridge to the Host's origin",
    await inPage(`JSON.stringify(window.desktopBridge) === '{"version":1}'`)
  )
  check(
    "gives the page no Node",
    await inPage(
      `typeof require === "undefined" && typeof process === "undefined"`
    )
  )
  check(
    "denies popups",
    await inPage(`window.open("https://example.com/") === null`)
  )
  await inPage(`location.href = "https://example.com/"`)
  await page.waitForTimeout(500)
  check("stays on the Host's origin", new URL(page.url()).origin === origin)
  await page.goto(`${origin}/nowhere/at/all`)
  await page.getByText("Nothing at this address").waitFor()
  check("serves a deep link", true)
} finally {
  await desktop.close()
  stopHost()
  rmSync(ROOT, { recursive: true, force: true })
}

/** Stop the Host Desktop started, which outlived it. */
function stopHost() {
  try {
    const { pid } = JSON.parse(
      readFileSync(join(STATE_DIR, "host.json"), "utf8")
    ) as { pid: number }
    process.kill(pid, "SIGTERM")
    check("leaves its Host running after it quits", true)
  } catch {
    check("leaves its Host running after it quits", false)
  }
}

for (const [name, ok] of checks) console.log(`${ok ? "✓" : "✗"} ${name}`)
process.exit(checks.every(([, ok]) => ok) ? 0 : 1)
