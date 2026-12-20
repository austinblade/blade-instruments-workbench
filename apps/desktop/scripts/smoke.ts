// `pnpm --filter @workbench/desktop smoke`: launch Desktop through
// Playwright's Electron driver and check the window it opens. Needs the
// Workbench built (`pnpm build`) and a display; not part of `pnpm verify`,
// which runs headless in CI.
import { fileURLToPath } from "node:url"

import { _electron as electron } from "playwright"

const APP = fileURLToPath(new URL("..", import.meta.url))
const checks: [string, boolean][] = []
const check = (name: string, ok: boolean) => checks.push([name, ok])

const desktop = await electron.launch({ args: [APP] })
try {
  const page = await desktop.firstWindow()
  await page.getByText("Nothing here yet").waitFor()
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
  await page.goto(`${origin}/sessions/abc`)
  await page.getByText("Nothing at this address").waitFor()
  check("serves a deep link", true)
} finally {
  await desktop.close()
}

for (const [name, ok] of checks) console.log(`${ok ? "✓" : "✗"} ${name}`)
process.exit(checks.every(([, ok]) => ok) ? 0 : 1)
