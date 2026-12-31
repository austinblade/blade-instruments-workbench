Feature: Sign in to model providers
  Before an Agent can work, I sign in to the model providers I use, all in
  one place, once for the Host.

  Not checked automatically:
    How the Set up page and the Settings modal look. Reviewed on the design
    board ("Sign in to pi"). Claude Code's own login, through `claude`, is
    checked by the adapter's tests and its real smoke, on a fake `claude`.

  Rule: Until a model provider is signed in, every Document asks me to set one up

    @web
    Scenario: Signed out, the Workbench asks me to set up model providers
      Given no model provider is signed in
      When I open the Workbench
      Then the Document asks me to set up my model providers
      And the Rail still lists my Sessions

    @web
    Scenario: Opening Settings from there shows my accounts
      Given no model provider is signed in
      When I open Settings from the Document
      Then Settings shows Accounts

    @web
    Scenario: Signed out, a Session asks me to set up model providers too
      Given no model provider is signed in
      And a Session in "~/dev/tally"
      When I open that Session
      Then the Document asks me to set up my model providers

  Rule: Settings lists the signed-in providers first, then the popular ones, and finds the rest

    @web
    Scenario: Signed-in providers come first
      Given I am signed in to "Anthropic"
      When I open Settings at "Accounts"
      Then Accounts lists "Anthropic" as signed in, above the popular providers

    @web
    Scenario: A provider that isn't popular is found by name
      Given no model provider is signed in
      When I open Settings at "Accounts"
      And I look for "Mistral"
      Then Accounts lists "Mistral"

  Rule: Signing in takes what the provider asks for: a key, the browser, or a device code

    @host
    Scenario: An API key signs in
      Given no model provider is signed in
      When I sign in to "Anthropic" with the API key "sk-ant-test"
      Then the Host is signed in to "Anthropic"

    @web
    Scenario: Signing in through the browser takes a pasted code
      Given no model provider is signed in
      When I sign in to "Anthropic" through the browser
      And I paste the code "abc#123"
      Then Accounts lists "Anthropic" as signed in

    @desktop
    Scenario: In Desktop, signing in through the browser opens my own browser
      Given Desktop is open
      When I sign in to "OpenAI" through the browser
      Then my browser opens OpenAI's sign-in page

    @web
    Scenario: Signing in with a device code shows the code to enter
      Given no model provider is signed in
      When I sign in to "GitHub Copilot"
      Then I am shown the code "WDJB-MJHT" to enter on GitHub

  Rule: Claude Code signs in with my Claude subscription, and the Host keeps its token

    Signing in runs `claude setup-token`: I open the page it prints and
    paste back the code, and the Host keeps the year-long token it makes,
    in its State Dir and never in my Keychain (adr/0018). I can paste a
    token I made with `claude setup-token` myself instead. Either counts
    against my subscription, not API credits. Signing out forgets the
    token. That `claude setup-token` is run on a terminal, and the token
    it prints is kept where the Agent can't read it, is `adapters/pi`'s
    tests' and `pnpm smoke`'s to prove.

    @web
    Scenario: Claude Code signs in through the browser
      Given no model provider is signed in
      When I sign in to "Claude Code" through the browser
      And I paste the code "abc#123"
      Then Accounts lists "Claude Code" as signed in

    @web
    Scenario: Claude Code signs in with a token I paste
      Given no model provider is signed in
      When I sign in to "Claude Code" with the token "sk-ant-oat01-test"
      Then Accounts lists "Claude Code" as signed in

    @web
    Scenario: Signed in to Claude Code alone, the Workbench is set up
      Given I am signed in to "Claude Code" alone
      When I open the Workbench
      Then the Document doesn't ask me to set up my model providers

    @web
    Scenario: Without Claude Code installed, Accounts says what to install
      Given Claude Code is not installed on the Host
      When I open Settings at "Accounts"
      Then Accounts says "Claude Code" needs "Claude Code" installed
      And "Claude Code" can't be signed in to

  Rule: Signing in or out reaches waiting Sessions silently; working ones pick it up when their Run settles

    @host
    Scenario: A waiting Session uses a new sign-in without being told
      Given a waiting Session in "~/dev/tally"
      When I sign in to "Anthropic" with the API key "sk-ant-test"
      Then the Session's Agent can use "Anthropic"
      And the Session's Conversation is unchanged

    @host
    Scenario: A working Session picks up a sign-in once its Run settles
      Given a Session in "~/dev/tally"
      And the Agent will reply "Done." when I let it
      And I prompt "Add a --json flag to tally export"
      When I sign in to "Anthropic" with the API key "sk-ant-test"
      And I let the Agent reply
      Then the Session's Agent can use "Anthropic"

  Rule: Credentials stay on the Host; no Client ever receives one

    @host
    Scenario: The Host API never carries a secret back
      Given I am signed in to "Anthropic" with the API key "sk-ant-test"
      When a Client reads the Host's accounts
      Then nothing it receives contains "sk-ant-test"
