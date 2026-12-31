---
status: accepted
date: 2026-12-22
---

# Claude Code reaches pi through the pinned claude bridge

The owner uses Claude models on their Claude subscription. driver gets
them from `pi-claude-bridge`, a pi package that runs Claude Code through
Anthropic's Agent SDK and offers its models as the `claude-bridge`
provider. driver installs it into the owner's global pi setup, which
adr/0004 rules out here.

## Decisions

- **The bridge is pinned as a dependency of `adapters/pi`**, next to pi,
  and an upgrade is a deliberate change. The adapter passes it to each
  Session's pi with `-e`, as it passes its own extension. pi still loads
  nothing it finds.
- **The workbench has its own Claude Code login.** Each pi child gets
  `CLAUDE_CONFIG_DIR`, pointing at a folder in pi's private agent dir in
  the State Dir. Claude Code keeps its login, settings and session files
  there. It never reads `~/.claude`, and a terminal `claude` never sees the
  workbench, just as with pi. The bridge's own config, logs and session
  pointers are in pi's agent dir already.
- **Claude Code is a Model Provider in Accounts.** The adapter lists it
  itself, since pi's SDK doesn't know it. It is signed in when
  `claude auth status` says so. Signing in runs `claude auth login`
  through the browser Method: the person opens the page it prints, and
  pastes back the code it gives. Signing out runs `claude auth logout`.
  (adr/0018 replaces this login with a `claude setup-token` token the
  Host keeps, so the sandboxed Agent never needs the Keychain.)
  Each runs through the Process Runner (adr/0008). Its models are offered
  only while it is signed in.
- **The workbench runs the person's installed Claude Code**, found on
  `PATH`, and names it to the bridge in `claude-bridge.json`. It never
  ships the Agent SDK's own `claude` binaries, which are under
  Anthropic's licence: `pnpm-workspace.yaml` ignores them. Without
  `claude` on `PATH`, Accounts says Claude Code is missing, and pi isn't
  given the bridge.

## Consequences

Claude Code runs as a child of the Session's pi, not of the Process
Runner, as pi's shell commands do. A sandbox around the pi child
(adr/0008) wraps it too, and its policy must let Claude Code reach
`~/.local` (or wherever `claude` is installed), the login folder, the
macOS keychain and Anthropic's API.

The model list in Accounts is built from pi's Anthropic catalogue, the
way the bridge builds its own, because the auth-runner doesn't load pi
extensions. A model the bridge adds beyond that catalogue (Claude Mythos)
isn't offered. Its names come without the bridge's context-size label.

The workbench's Claude Code login is separate from the person's terminal
one, so they sign in once more. Claude Code counts its usage against the
same subscription either way.
