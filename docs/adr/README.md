# Decisions

One file per decision that is hard to reverse, surprising without context,
and the result of a real trade-off. Numbered in order. A superseded decision
stays, with its status pointing at what replaced it. A new one is
`proposed` until the owner accepts it.

- [0001](0001-the-workbench-is-a-host-and-its-clients.md): the workbench is
  a headless Host, and windows are Clients of it
- [0002](0002-desktop-is-electron-and-the-workbench-is-served-by-its-host.md):
  Desktop is Electron, and the Workbench is a TanStack Start SPA its Host
  serves
- [0003](0003-the-agent-runtime-is-a-port.md): the agent runtime is a port,
  and the workbench speaks its own language
- [0004](0004-pi-is-pinned-and-private.md): pi is pinned, private, and run
  as a child over RPC
- [0005](0005-bounded-contexts-are-packages.md): bounded contexts are
  packages in one monorepo, and their boundaries are checked
- [0006](0006-features-are-the-capability-catalogue.md): Features are the
  capability catalogue, as in pi-crust
- [0007](0007-blade-instruments-ui-is-the-design-system.md): Blade
  Instruments UI is the design system
- [0008](0008-every-process-starts-through-the-process-runner.md): every
  process starts through the Process Runner, so a sandbox can wrap it
- [0009](0009-extensions-are-packages-enabled-per-project.md): Extensions
  are packages, enabled per Project, behind a message-only API
- [0010](0010-sessions-outlive-the-host.md): Sessions outlive the Host: the
  Host keeps their Event Logs, and the Agent resumes
- [0011](0011-desktop-ships-as-a-signed-dmg-updated-from-github-releases.md):
  Desktop ships as a signed DMG, updated from every passing push to main
- [0012](0012-claude-code-reaches-pi-through-the-pinned-claude-bridge.md):
  Claude Code reaches pi through the pinned claude bridge, with its own
  login
- [0013](0013-a-subagent-is-a-session.md): a Subagent is a Session, and
  Delegation is core, not an Extension
- [0014](0014-the-design-board-keeps-designs-in-the-project.md): the Design
  Board keeps Designs in the Project, and Extensions gain Settings, a data
  folder and a way to prompt
- [0016](0016-a-context-budget-sets-when-the-agent-compacts.md): a
  Context Budget sets when the Agent compacts, and the summary keeps the
  person's words
- [0017](0017-the-agent-runs-under-a-pinned-nono.md): the Agent runs
  under a pinned nono, and its starter names what it needs
- [0018](0018-the-agent-holds-stand-in-credentials.md): the sandboxed
  Agent holds Stand-in Credentials, never the Keychain
