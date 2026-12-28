Feature: Sandbox the Agent
  I let an Agent work on a Project without letting it read or change the
  rest of my machine, so that I can leave it running, and later reach its
  Host from somewhere else (adr/0016).

  The sandbox is nono, pinned. `WORKBENCH_SANDBOX` chooses it: `auto`
  (the default) sandboxes when nono can run here, `nono` requires it, and
  `none` turns it off. Only the Agent is sandboxed, with every command it
  runs. My Terminals, the Host's git and signing in are not.

  Not checked automatically, as Scenarios:
    What the sandbox allows. `adapters/processes-nono`'s tests prove it on
    the pinned nono, on macOS and on Linux: the Agent reads and changes its
    Project, commits from a linked Worktree, reads the AGENTS.md files
    above it, writes its tools' caches, and reaches the network. It can't read `~/.ssh` or
    `~/.zshrc`, can't write outside its Project, and can't change its
    repository's git config or hooks. Its output reaches the Host byte for
    byte, and stopping it ends nono too. One real Session under nono is
    `pnpm e2e`'s. How the lock, the strip and the Sandbox View look is
    reviewed on the design board ("Sandbox the Agent", View A).

  Rule: A Session whose Agent is sandboxed shows a closed lock

    @host
    Scenario: With the sandbox on, a Session's Agent runs sandboxed
      Given the sandbox is on
      And a Project "~/dev/tally"
      When I open a Session in "~/dev/tally"
      Then the Session says its Agent is sandboxed to "~/dev/tally"

    @web
    Scenario: The Composer shows a closed lock
      Given the sandbox is on
      And a Session in "~/dev/tally"
      When I open that Session
      Then the Composer shows the lock as "Sandboxed"
      And no warning says the Agent isn't sandboxed

  Rule: An unsandboxed Agent shows an open lock and a warning

    @host
    Scenario: With the sandbox off, a Session's Agent runs unsandboxed
      Given the sandbox is off
      And a Project "~/dev/tally"
      When I open a Session in "~/dev/tally"
      Then the Session says its Agent is not sandboxed

    @web
    Scenario: The Session warns that its Agent can reach everything I can
      Given the sandbox is off
      And a Session in "~/dev/tally"
      When I open that Session
      Then the Composer shows the lock as "Not sandboxed"
      And a warning says the Agent can read and change anything I can

  Rule: The lock opens the Sandbox View, which says what the Agent may change, read and reach

    @host
    Scenario: A sandboxed Session's Policy names its folder, its instructions and the network
      Given the sandbox is on
      And a Project "~/dev/tally"
      And "~/dev/AGENTS.md" exists
      When I open a Session in "~/dev/tally"
      Then the Session's Agent may change "~/dev/tally"
      And it may read "~/dev/AGENTS.md"
      And it may reach the network

    @web
    Scenario: Clicking the lock opens the Sandbox View in the Canvas
      Given the sandbox is on
      And a Session in "~/dev/tally"
      When I open that Session
      And I click the lock
      Then the Canvas has active Tab "Sandbox"
      And the Sandbox View says the Agent changes "tally"
      And the Sandbox View says the Agent can't touch the rest of my home

    @web
    Scenario: An unsandboxed Session's Sandbox View says why
      Given the sandbox is off
      And a Session in "~/dev/tally"
      When I open that Session
      And I click the lock
      Then the Sandbox View says the Agent is not sandboxed

  Rule: The Agent may change its tools' caches, and nothing else in my home

    So that installing a Project's packages works under the sandbox, the
    Agent may change the caches of pnpm, npm and corepack, each by name.
    Those caches are shared with my other Projects, and with what I run
    unsandboxed: a poisoned one is a way out of the sandbox, until
    per-Project grants can keep them apart (adr/0016).

    @host
    Scenario: A sandboxed Session's Policy names its tools' caches
      Given the sandbox is on
      And a Project "~/dev/tally"
      And my tools keep caches in "~/.npm" and "~/.cache/node/corepack"
      When I open a Session in "~/dev/tally"
      Then the Session's Agent may change "~/.npm", for its tools' caches
      And it may change "~/.cache/node/corepack", for its tools' caches
      And it may not change "~/.cache"

    @web
    Scenario: The Sandbox View says the Agent changes its tools' caches
      Given the sandbox is on
      And a Session in "~/dev/tally"
      When I open that Session
      And I click the lock
      Then the Sandbox View says the Agent changes "tally" and its tools' caches

  Rule: A Host that requires the sandbox and can't run it starts no Agent

    @host
    Scenario: Without nono, a Session won't open rather than run unsandboxed
      Given the sandbox is required
      And nono can't run here
      When I try to open a Session in "~/dev/tally"
      Then the Host refuses, saying the sandbox can't run here
      And no Agent started
