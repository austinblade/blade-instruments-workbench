---
status: accepted
date: 2026-12-19
---

# The agent runtime is a port, and the workbench speaks its own language

We want to be able to replace pi with a runtime of our own one day. driver
conformed to pi all the way through: pi's records reached the window, and
driver's server parsed entries that pi's extensions owned. Replacing pi
there would mean a rewrite.

## Decisions

- **The Agent Runtime is a port** (`packages/agent-runtime`), written in
  the workbench's own types. It can open, prompt, steer and stop a Session.
  It streams the Session's events, lists its Sessions, and says which
  optional operations it supports (fork, compaction, and so on).
- **pi is one adapter** (`adapters/pi`): an anticorruption layer that
  translates in both directions. No raw pi record passes through, and
  there is no `extra` field. What our types can't say yet is dropped and
  logged. Saying it later is a deliberate change to the port.
- **The port has a contract suite.** The fake runtime (the one `@host`
  Scenarios run on) and the pi adapter both pass it, so a future runtime
  has its definition of done waiting.

## Considered

- **Conform to pi** (driver, pi-crust): cheaper now, and it loses nothing
  in translation. Rejected because the coupling lands in the reducer, the
  views and the tests.
- **pi's SDK as the port.** Rejected: that would make pi's shape our
  interface.
