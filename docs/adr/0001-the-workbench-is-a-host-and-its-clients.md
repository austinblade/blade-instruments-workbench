---
status: accepted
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
- **Events carry an Epoch and a Sequence.** The Epoch names one run of the
  Host, so a restarted Host's Sequences never collide with ones a Client
  already saw. A Client attaches with the last Epoch and Sequence it saw.
  On the same Epoch, the Host replays what it missed. On a different Epoch,
  or when the gap is too old, the Host sends a fresh state. A reconnect
  over a flaky network is the same code path as a first open.
- **Every Client pairs.** Local Clients pair too, with a token the Host
  issues and keeps across restarts. The Host listens on loopback and checks
  the `Host` header and the WebSocket `Origin` as well as the token. A
  remote Host is reached through a tunnel (SSH, a tailnet) until we need it
  to serve TLS itself.
- **The Host stops itself.** A detached Host outlives Desktop, even
  `kill -9`, so stopping it is built: an idle policy and a stop command.
  It doesn't stop because Desktop did.
- **Adopting checks the version.** Desktop adopts a running Host only if
  its pid is alive, its health check answers with that pid, and its
  version matches. Otherwise Desktop stops it and starts its own.

The desktop-host spike proved this shape (`spikes/desktop-host/FINDINGS.md`).

## Considered

- **Sessions in Electron's main process.** Simpler, but a Session dies with
  the app, and a remote Host would need Electron.
- **One pi per window**, as pi-crust does. Rejected for the same reasons.

## Not now

Serving TLS from the Host, more than one person per Host, and mobile
Clients.
