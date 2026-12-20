/** The Desktop Bridge as the page sees it. Absent in a plain browser. */
export type DesktopBridge = {
  version: 1
  hostToken(): Promise<string | null>
  pickDirectory(): Promise<string | null>
  notify(title: string): Promise<void>
}

declare global {
  interface Window {
    desktopBridge?: DesktopBridge
    __spike?: unknown
  }
}

export const bridge = (): DesktopBridge | undefined =>
  typeof window === "undefined" ? undefined : window.desktopBridge
