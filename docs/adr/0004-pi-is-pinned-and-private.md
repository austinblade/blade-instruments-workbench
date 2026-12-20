---
status: accepted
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
  workbench. `PI_OFFLINE=1` keeps startup off the network.
- **pi's own discovery is off, and the adapter passes every resource
  explicitly.** `HOME` stays the person's, because the agent's shell needs
  their git, ssh and `gh` setup, and pi discovers skills and probes
  credentials through `HOME` (`~/.agents/skills`, `~/.config/gcloud`). So
  the adapter passes `--no-skills`, and adds what it wants with `--skill`
  and `-e`.
- **One `pi --mode rpc` child per open Session.** pi is started from the
  package's `./rpc-entry` export, through the Process Runner (adr/0008),
  under the Host's Node, with an environment built from an allowlist.
  Framing is strict JSONL split on LF, without Node's `readline`.
- **Sign-in is the one place the adapter uses pi's SDK,** because RPC has
  no login. A short-lived auth-runner child, started through the Process
  Runner, calls `ModelRuntime.login()` against the private `auth.json`, and
  bridges its prompts to the Workbench over its stdio.
- **The workbench's tools reach pi as an extension the adapter supplies**,
  and they talk back only over the RPC stream. There are no environment
  variable back-channels, HTTP calls or shared files. The channels are:
  - a tool result's `details`, for a tool call;
  - `appendEntry` (arriving as `entry_appended`), for anything outside a
    tool call, including the list of tools at session start, since RPC
    can't list them;
  - `ctx.ui` dialogs, for a question to the person.

  `sendMessage` is not a channel to the Host, because it enters the
  model's context.

## Consequences

You sign in to pi inside the workbench, once. A running pi doesn't see a
new credential, so signing in or out restarts idle Session children, and
busy ones pick it up on their next start. Sessions you start in a terminal
pi don't appear in the workbench.

The pi-private spike proved this (`spikes/pi-private/FINDINGS.md`).
