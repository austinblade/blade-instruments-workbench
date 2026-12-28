import type { BrowserPages } from "@workbench/desktop-bridge"
import type { ExtensionBrowserPage } from "@workbench/extension-api"

/** A Session's Page in Desktop's Browser, as an Extension's View has it. */
export function sessionPage(
  browser: BrowserPages,
  sessionId: string
): ExtensionBrowserPage {
  return {
    show: (bounds) => void browser.show(sessionId, bounds),
    hide: () => void browser.hide(sessionId),
    open: (url) => void browser.open(sessionId, url),
    go: (to) => void browser.go(sessionId, to),
    watch: (listener) => browser.watch(sessionId, listener),
    pick: () => browser.pick(sessionId),
  }
}
