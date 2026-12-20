---
status: proposed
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
- **Native abilities come through the Desktop Bridge.** The browser view,
  pickers, notifications and the badge are exposed by a typed preload
  surface (`packages/desktop-bridge`) to the paired Host's origin only.
  When the bridge is absent, Views that need it are not offered.

## Considered

- **Start's server functions running in Electron's main process.** Rejected:
  it puts the Host inside Electron (adr/0001) and gives us a second way of
  calling the Host.
- **Bundling the Workbench into Electron (`app://`).** Rejected: a remote
  Host of a different version would get a mismatched Client.
