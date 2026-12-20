// What Desktop lends the Workbench through its preload (adr/0002). The
// preload exposes it only to the Host's exact origin, so in a plain browser
// it is absent and the Views that need it are not offered.
//
// Phase 1: an empty surface. Each ability (pickers, notifications, the
// badge, the browser view) arrives with the Feature that needs it.

/** The abilities Desktop lends. `version` says which surface this is. */
export type DesktopBridge = {
  readonly version: 1
}

/** The global the preload exposes the bridge under. */
export const BRIDGE_GLOBAL = "desktopBridge"
