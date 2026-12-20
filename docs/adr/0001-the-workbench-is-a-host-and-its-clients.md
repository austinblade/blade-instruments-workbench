---
status: proposed
date: 2026-12-19
---

# The workbench is a headless Host, and windows are Clients of it

Sessions have to keep running with no window open, and run on another
machine. So a headless Node **Host** owns them. Every window, and any
browser, is a **Client** that attaches over one **Host API** (HTTP and
WebSocket).

## Decisions

- **The Host owns the Sessions.** It also owns their Event Logs and the
  State Dir. Closing a window **detaches** that window; it never stops a
  Session. An idle policy in the Host closes unattended Sessions.
- **The Host API is the only seam.** A Client never reads the Host's files
  by path. Files, diffs and documents cross the Host API as content.
- **Events carry a Sequence.** A Client attaches with the last one it saw,
  and the Host replays what it missed, or sends a fresh state when the gap
  is too old. A reconnect over a flaky network is the same code path as a
  first open.
- **Every Client pairs.** Local Clients pair too, with a token the Host
  issues. The Host listens on loopback, and a remote Host is reached
  through a tunnel (SSH, a tailnet) until we need it to serve TLS itself.

## Considered

- **Sessions in Electron's main process.** Simpler, but a Session dies with
  the app, and a remote Host would need Electron.
- **One pi per window**, as pi-crust does. Rejected for the same reasons.

## Not now

Serving TLS from the Host, more than one person per Host, and mobile
Clients.
