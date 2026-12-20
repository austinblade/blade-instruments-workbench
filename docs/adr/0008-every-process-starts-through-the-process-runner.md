---
status: proposed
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
- **The State Dir sits outside anything a sandbox may write.** A future
  approval socket lives there.

## Not now

The following are reserved words, not built:

- Sandbox Policies beyond "none";
- **Approvals**: nono asking the person, which makes a Session blocked;
- **Audit Trails**: `nono audit show --json` per Session, read beside the
  conversation.

First, a spike: does `pi --mode rpc` under `nono run` keep its stdio
framing intact?
