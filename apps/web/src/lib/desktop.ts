import { BRIDGE_GLOBAL, type DesktopBridge } from "@workbench/desktop-bridge"

/** What Desktop lends the Workbench; nothing in a plain browser (adr/0002). */
export const desktop = () =>
  (globalThis as { [BRIDGE_GLOBAL]?: DesktopBridge })[BRIDGE_GLOBAL]
