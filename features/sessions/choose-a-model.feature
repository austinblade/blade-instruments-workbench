Feature: Choose a model
  I choose what the Agent runs on from the Composer, and see what the
  Session has used beneath it.

  Not checked automatically:
    How the model picker and usage readout look. Reviewed on the design board
    ("Choose a model"). Smart model routing is not part of this Feature.

  Rule: The model picker browses by provider and searches across providers

    @web
    Scenario: One provider has no submenu
      Given only "Anthropic" is signed in
      When I open the model picker
      Then I can pick a model without opening a provider

    @web
    Scenario: Search includes older models and identifies their providers
      Given "Anthropic" and "GitHub Copilot" each offer an older "Claude Opus" model
      When I search for "Claude Opus" in the model picker
      Then I see the older models under their respective providers

    @web
    Scenario: Browsing keeps older versions out of the way
      Given "Anthropic" offers newer and older versions of a model
      When I browse its models without searching
      Then the older versions stay hidden except for my current model
      And I can show the older versions without leaving the menu

  Rule: Claude Code's models are offered under Claude Code, apart from Anthropic's

    @web
    Scenario: The same model from Claude Code and Anthropic is offered under each
      Given "Claude Code" and "Anthropic" are signed in, each offering "Claude Opus 5.5"
      When I open the model picker
      Then "Claude Opus 5.5" is offered under "Claude Code" and under "Anthropic"

  Rule: The model picker offers the thinking levels the selected model supports
    A model with no thinking to choose shows none.

    @web
    Scenario: Changing models updates the thinking choices
      Given the selected model supports "high" thinking
      When I choose a model that only supports "off"
      Then the thinking level is "off"
      And the model picker offers no thinking

    @web
    Scenario: The arrow keys move along the thinking levels
      Given the selected model supports "high" thinking
      When I press ← and ↵ on "high" thinking in the model picker
      Then the thinking level is "medium"

    @web
    Scenario: Choosing a thinking level leaves the model picker open
      Given the selected model supports "high" thinking
      When I choose "low" thinking in the model picker
      Then the thinking level is "low"
      And the model picker is still open

  Rule: The Composer's choice applies to this Session unless saved as the default

    @host
    Scenario: The choice on the empty Composer applies from the first Prompt
      Given the default model is "Claude Sonnet"
      When I start a Session with "Claude Opus" and "high" thinking
      Then its first Prompt runs on "Claude Opus" with "high" thinking
      And the default model is still "Claude Sonnet"

    @host
    Scenario: A change during a Run applies from the next model request
      Given a Session is working on "Claude Sonnet"
      When I choose "Claude Opus" before the Agent's next model request
      Then that request uses "Claude Opus"
      And the Run is not restarted

    @host
    Scenario: Saving a default changes new Sessions, not other open Sessions
      Given another Session is open on "Claude Sonnet"
      When I save "Claude Opus" and "high" thinking as the default
      Then a new Session starts with "Claude Opus" and "high" thinking
      And the other open Session still uses "Claude Sonnet"

  Rule: The readout shows this Session's context use and reported cost

    @web
    Scenario: The readout updates as the Session works
      Given the Session has used 42 percent of its context and cost $0.18
      Then I see "42%" and "$0.18" below the Composer
      When the Session's context use reaches 86 percent
      Then "86%" is shown as a warning

    @web
    Scenario: Unavailable usage is not shown as zero
      Given the Host has not reported usage for the Session
      Then the usage readout is absent
