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
- **pi uses only the resources the adapter passes.** `HOME` stays the
  person's, because the agent's shell needs their git, ssh and `gh` setup,
  and pi discovers skills and probes credentials through `HOME`
  (`~/.agents/skills`, `~/.config/gcloud`). So the adapter passes
  `--no-skills`, and adds what it wants with `--skill` and `-e`.
  `--no-skills` stops pi offering what it finds, not looking: pi still
  lists `~/.agents/skills` (and each `.agents/skills` above the working
  folder), stats each `SKILL.md` and reads any `.gitignore`, `.ignore` or
  `.fdignore` there, then drops what it found. It never opens a
  `SKILL.md` it wasn't passed. We accept those reads, because they are
  read-only and pi uses nothing it finds there
  (`spikes/pi-auth/FINDINGS.md`, 6.3, which says it reads a `SKILL.md`;
  pi 1.8.0's `package-manager.js` and a traced child say it doesn't).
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

You sign in to pi inside the workbench, once. A running pi re-reads
`auth.json` on every request, and locks it to refresh a token, so a new
key, a refresh or a sign-out reaches every Session child without a
restart, and children sharing the file refresh a token only once. What
goes stale is pi's list of available models: after signing in or out, the
adapter refreshes it through a command in the extension it supplies
(`ctx.modelRegistry.refresh()`), in idle children at once and in busy ones
when their Run settles. Sessions you start in a terminal pi don't appear in
the workbench.

The pi-private spike proved the private setup
(`spikes/pi-private/FINDINGS.md`), and the pi-auth spike proved sign-in,
the shared `auth.json` and the refresh (`spikes/pi-auth/FINDINGS.md`). The
adapter's real smoke also checks that a busy child picks up the model list
only after its Run settles.
