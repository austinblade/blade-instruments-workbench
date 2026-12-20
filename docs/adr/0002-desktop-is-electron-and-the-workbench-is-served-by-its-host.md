---
status: accepted
date: 2026-12-19
---

# Desktop is Electron, and the Workbench is a TanStack Start SPA its Host serves

## Decisions

- **Desktop is Electron.** Its main process starts a local Host or adopts
  one that is already running, keeps the list of Connections and opens
  windows. It never runs a Session.
- **The Workbench is TanStack Start in SPA mode.** It has no server
  functions and no server routes. Its server is the Host, reached through
  the Host API.
- **The Host serves the built Workbench.** A window loads the Workbench
  from the Host it is connected to, so the Client always matches its Host's
  protocol. The same Workbench works in a plain browser.
- **The Workbench's shell is location-agnostic.** The root route stays
  bare, because it is rendered into the prerendered shell. The app's frame
  lives in a pathless layout, the root's outlet is wrapped in `ClientOnly`
  (without it, warm reloads throw React #418), unknown paths go to a splat
  route, and the build runs from the app's own directory.
- **On the desktop, the Host runs on Electron's binary**
  (`ELECTRON_RUN_AS_NODE`), so we ship no Node and a Finder launch's PATH
  doesn't matter. On a server it runs on plain Node. So the Host's code
  targets Electron's Node major, and the `RunAsNode` fuse stays on.
- **Native abilities come through the Desktop Bridge.** The browser view,
  pickers, notifications and the badge are exposed by a typed preload
  surface (`packages/desktop-bridge`) to the paired Host's exact origin
  only. The preload checks the origin before exposing anything, and main
  checks it again on every IPC call. Main blocks navigation and redirects
  to other origins, and denies popups and permission requests. When the
  bridge is absent, Views that need it are not offered.

The desktop-host spike proved this shape (`spikes/desktop-host/FINDINGS.md`).

## Considered

- **Start's server functions running in Electron's main process.** Rejected:
  it puts the Host inside Electron (adr/0001) and gives us a second way of
  calling the Host.
- **Bundling the Workbench into Electron (`app://`).** Rejected: a remote
  Host of a different version would get a mismatched Client.
