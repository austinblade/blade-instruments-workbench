import { HostClient, inMemoryTransport } from "@workbench/host-client"

import { FakeDesktop } from "./fake-desktop"
import { FakeHost } from "./fake-host"
import { WorkbenchDriver } from "./workbench-driver"

/*
 * What one `@web` Scenario works with: a Host speaking the Host API, the
 * real Client reaching it in memory, and the Workbench on top.
 */
export class World {
  /**
   * The pages the Workbench opened, by address. None really opens: a
   * person's browser would block it as a popup, or the person would leave.
   */
  readonly opened: string[] = []
  private readonly open = window.open
  /** What the Workbench put on the clipboard, last. */
  clipboard: string | undefined

  constructor() {
    window.open = (url?: string | URL) => {
      this.opened.push(String(url))
      return null
    }
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => void (this.clipboard = text),
      },
    })
  }

  readonly host = new FakeHost()
  /** Desktop around the Workbench, once a Scenario says so; else a browser. */
  desktop: FakeDesktop | undefined

  /** The Workbench is in Desktop: its Bridge is on the page. */
  inDesktop() {
    if (!this.desktop) {
      this.desktop = new FakeDesktop()
      this.desktop.install()
    }
    return this.desktop
  }

  readonly client = new HostClient(inMemoryTransport(this.host))
  readonly workbench = new WorkbenchDriver()
  /** A second window, in Scenarios with two: its own Client and Workbench. */
  other: { client: HostClient; workbench: WorkbenchDriver } | undefined
  /** The Session a Scenario is about: the last one it gave. */
  sessionId: string | undefined
  /** The Tool Call a Scenario last named, by its target: what "it" is. */
  it: string | undefined
  /** What a Given said that a later step needs: a provider, my Model. */
  scenario: { provider: string; current: string } | undefined

  async end() {
    window.open = this.open
    delete (navigator as { clipboard?: unknown }).clipboard
    window.localStorage.removeItem("workbench:canvas")
    window.localStorage.removeItem("workbench:theme")
    window.localStorage.removeItem("workbench:ask-discard")
    document.documentElement.classList.remove("dark")
    FakeDesktop.uninstall()
    await this.workbench.stop()
    await this.client.close()
    await this.other?.workbench.stop()
    await this.other?.client.close()
  }
}

let current: World | undefined

/** The World of the Scenario running now, made on its first step. */
export const world = () => (current ??= new World())

export async function endWorld() {
  await current?.end()
  current = undefined
}
