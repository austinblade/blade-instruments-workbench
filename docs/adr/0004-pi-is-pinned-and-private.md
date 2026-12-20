---
status: proposed
date: 2026-12-19
---

# pi is pinned, private, and run as a child over RPC

driver ran inside the owner's global pi setup. Its extensions loaded into
every terminal pi, and terminal pis' packages loaded into driver's. The
workbench keeps the two apart.

## Decisions

- **pi is pinned as a dependency of `adapters/pi`.** It is never taken from
  `PATH`, and an upgrade is a deliberate change.
- **pi gets a private agent directory** inside the Host's State Dir. Its
  settings, auth, models, packages and sessions all live there. The
  workbench never reads or writes `~/.pi`, and a terminal pi never sees the
  workbench.
- **One `pi --mode rpc` child per open Session.** pi is started through the
  Process Runner (adr/0008) under the Host's Node, with an environment
  built from an allowlist. Framing is strict JSONL, without Node's
  `readline`.
- **The workbench's tools reach pi as an extension the adapter supplies**,
  and they talk back only over the RPC stream. There are no environment
  variable back-channels, HTTP calls or shared files.

## Consequences

You sign in to pi inside the workbench, once. Sessions you start in a
terminal pi don't appear in the workbench.
