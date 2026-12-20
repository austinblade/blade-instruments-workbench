---
status: accepted
date: 2026-12-19
---

# Every process starts through the Process Runner, so a sandbox can wrap it

We will sandbox and audit what agents do with [nono](https://nono.sh). nono
wraps a whole process (`nono run --profile <policy> -- <command>`) and, in
its supervised mode, keeps a hash-chained audit log per session. So the
seam we need is *one place that starts processes*.

## Decisions

- **The Process Runner is a port** owned by `contexts/sandbox`. It is the
  only way to start a process, including:
  - agents;
  - terminals and run configurations;
  - git;
  - Extensions' host parts, once they run out of process.
- **Every start names its Project and its purpose** (agent, terminal, run,
  git). Today `adapters/processes-node` just spawns. Later,
  `adapters/processes-nono` resolves the Project's Sandbox Policy for that
  purpose and wraps the command. No caller changes.
- **A child's environment is built from an allowlist.** It never inherits
  the Host's environment. Credentials are later injected at nono's proxy,
  not passed in the environment.
- **The State Dir sits outside every Project.** nono refuses to grant any
  folder that contains its own state, so a Project containing the State
  Dir couldn't be sandboxed. A future approval socket lives there too.
- **The Runner owns its children's lifetime.** It holds stdin's write end
  and stops a child by closing it, never by SIGKILLing nono, because a
  killed nono leaves its child running with no audit. On start, the Host
  sweeps nono sessions still marked running.

## How `processes-nono` will work

The nono spike (`spikes/nono/FINDINGS.md`) proved that pi's RPC framing
survives under nono and that the sandbox denies what it should. It settled
these:

- **Supervised mode, `nono run --silent`.** Only `run` audits and only `run`
  can ask for approvals. nono writes only to stderr, which the Runner reads
  as diagnostics, never as protocol.
- **One profile rendered per start**, from the Project's Sandbox Policy
  plus the Purpose's runtime paths. The Project is granted with
  `--workdir <path> --allow-cwd`. We write our own profiles and never
  install a nono registry pack, because the pi pack edits
  `~/.pi/agent/settings.json`.
- **nono's own state lives in the State Dir**, via `XDG_*` on nono's
  environment, with `NONO_NO_UPDATE_CHECK=1`.
- **Each start gets its own `TMPDIR`**, because nono grants write on it.
- **A Sandbox Policy decides whether pi sees `AGENTS.md` files above the
  Project.** A sandbox denies those reads unless the policy grants them.

## Not now

The following are reserved words, not built:

- Sandbox Policies beyond "none";
- **Approvals**: nono asking the person, which makes a Session blocked. It
  arrives as an HTTP `POST` on a Unix socket in the State Dir. On macOS
  nono asks only about network, credentials and named commands; a file
  outside the policy is simply denied. Asking about files is Linux-only.
- **Audit Trails**: `nono audit show --json` per Session, read beside the
  conversation. On macOS they are coarse: the command, the grants, timing,
  exit code, plus network and command events when those are policed. They
  hold no file activity.
