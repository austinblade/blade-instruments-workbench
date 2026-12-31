Feature: Sandbox the Agent
  I let an Agent work on a Project without letting it read or change the
  rest of my machine, so that I can leave it running, and later reach its
  Host from somewhere else (adr/0017).

  The sandbox is nono, pinned. `WORKBENCH_SANDBOX` chooses it: `auto`
  (the default) sandboxes when nono can run here, `nono` requires it, and
  `none` turns it off. Only the Agent is sandboxed, with every command it
  runs. My Terminals, the Host's git and signing in are not.

  Not checked automatically, as Scenarios:
    What the sandbox allows. `adapters/processes-nono`'s tests prove it on
    the pinned nono, on macOS and on Linux: the Agent reads and changes its
    Project, commits from a linked Worktree, reads the AGENTS.md files
    above it, writes its tools' caches, and reaches the sites its Policy
    names. It can't read `~/.ssh` or `~/.zshrc`, can't write outside its
    Project, can't change its repository's git config or hooks, can't
    reach any other site or port, and can't look names up. A Credential
    the Host keeps reaches its site in place of the stand-in the Agent
    holds, the Agent's environment holds only the stand-in, a request
    without it is turned away, and the Agent can't reach my Keychain. Its output
    reaches the Host byte for byte, and stopping it ends nono too. One real Session under nono is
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
    Scenario: A sandboxed Session's Policy names its folder and its instructions
      Given the sandbox is on
      And a Project "~/dev/tally"
      And "~/dev/AGENTS.md" exists
      When I open a Session in "~/dev/tally"
      Then the Session's Agent may change "~/dev/tally"
      And it may read "~/dev/AGENTS.md"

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
    per-Project grants can keep them apart (adr/0017).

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

  Rule: The Agent reaches my model providers, npm and GitHub, and no other site

    It reaches the providers I'm signed in to, for their models and to
    keep me signed in, and each local model on its port. It also reaches
    npm's registry and GitHub, so that installing packages and fetching
    with git still work. What it reaches is fixed when it starts. A
    provider I sign in to later is reached from the Agent's next Prompt.
    It can't look names up itself, and a command that ignores the
    proxy, ssh among them, reaches nothing. What it sends to those sites
    can still carry my Project: this narrows where it reaches, not
    whether (adr/0017).

    @host
    Scenario: A sandboxed Session's Policy names the sites its Agent reaches
      Given the sandbox is on
      And I am signed in to "Anthropic" with the API key "sk-ant-test"
      And a Project "~/dev/tally"
      When I open a Session in "~/dev/tally"
      Then the Session's Agent may reach "api.anthropic.com", for Anthropic
      And it may reach "registry.npmjs.org", for npm
      And it may reach "github.com", for GitHub
      And it may not reach "api.openai.com"

    @host
    Scenario: A local model is reached on its port
      Given the sandbox is on
      And a local model at "http://127.0.0.1:11434/v1"
      And a Project "~/dev/tally"
      When I open a Session in "~/dev/tally"
      Then the Session's Agent may reach "localhost:11434", for the local model

    @host
    Scenario: After I sign in to another provider, the Agent reaches it from its next Prompt
      Given the sandbox is on
      And I am signed in to "Anthropic" with the API key "sk-ant-test"
      And a waiting Session in "~/dev/tally"
      When I sign in to "OpenAI" with the API key "sk-test"
      Then the Session's Agent may not reach "api.openai.com" yet
      When the Agent replies "Done." to "Carry on"
      Then the Session's Agent may reach "api.openai.com", for OpenAI

    @web
    Scenario: The Sandbox View names the sites the Agent reaches
      Given the sandbox is on
      And Agents reach Anthropic
      And a Session in "~/dev/tally"
      When I open that Session
      And I click the lock
      Then the Sandbox View says the Agent reaches "Anthropic, npm and GitHub"
      And the Sandbox View lists "api.anthropic.com" for Anthropic
      And the Sandbox View says the Agent can't touch other sites

  Rule: The Agent holds a stand-in for a key the Host keeps, never the key or my Keychain

    Claude Code's token is kept by the Host, in its State Dir. The Agent
    is given a stand-in shaped like it, and the sandbox swaps the stand-in
    for the token on its way to Anthropic, so the Agent can use my
    subscription and can't read the token (adr/0018). Nothing under the
    sandbox reaches my Keychain. Without the sandbox, the Agent is given
    the token itself. pi's own providers' keys get stand-ins next.

    @host
    Scenario: A sandboxed Session's Policy says which site it reaches with a stand-in
      Given the sandbox is on
      And the Agent holds a stand-in for Anthropic's key
      And I am signed in to "Anthropic" with the API key "sk-ant-test"
      And a Project "~/dev/tally"
      When I open a Session in "~/dev/tally"
      Then the Session's Agent may reach "api.anthropic.com", for Anthropic, with a stand-in
      And it may reach "registry.npmjs.org", for npm, with no stand-in

    @web
    Scenario: The Sandbox View says the Agent holds a stand-in for Claude Code's key
      Given the sandbox is on
      And Agents reach Claude Code with a stand-in
      And a Session in "~/dev/tally"
      When I open that Session
      And I click the lock
      Then the Sandbox View lists "api.anthropic.com" for Claude Code, with a stand-in
      And the Sandbox View says the Agent holds a stand-in for Claude Code's key
      And the Sandbox View says the Agent can't touch my Keychain

  Rule: A Host that requires the sandbox and can't run it starts no Agent

    @host
    Scenario: Without nono, a Session won't open rather than run unsandboxed
      Given the sandbox is required
      And nono can't run here
      When I try to open a Session in "~/dev/tally"
      Then the Host refuses, saying the sandbox can't run here
      And no Agent started
