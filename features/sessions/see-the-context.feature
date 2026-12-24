Feature: See the context
  I want to see how full a Session's context is against its Context Budget,
  and see when the Agent compacts it, so a long Session neither degrades
  unnoticed nor forgets without my knowing. I can compact a Session myself,
  or stop it compacting. Compaction never stops a Run.

  Not checked automatically:
    How the context meter, its popover, the Compaction mark and Settings ›
    Context look, and how a Compaction animates: arrows clamp the word
    "Compacting" while it works ("Compaction animation — L · Clamp").
    Reviewed on the design board ("Context meter"). What the
    summary keeps is "Keep the person's words".

  Rule: A Model compacts at the Host's Context Budget, or at 80% of its window if that is less
    A Model can have its own Context Budget instead, never more than its
    window. A changed budget applies to an open Session from its next Prompt.

    @host
    Scenario: The default budget follows the window
      Given the Context Budget is the default
      Then a Session on a Model with a 1M window compacts at 400k
      And a Session on a Model with a 200k window compacts at 160k

    @host
    Scenario: A Model's own budget takes the place of the Host's
      Given the Context Budget is 250k
      And "Claude Sonnet 5.5" has a Context Budget of its own of 120k
      Then a Session on "Claude Sonnet 5.5" compacts at 120k

    @host
    Scenario: A budget larger than its Model's window is refused
      When I give "Claude Sonnet 5.5", with a 200k window, a Context Budget of 300k
      Then it is refused, naming the window
      And "Claude Sonnet 5.5" still compacts at 160k

  Rule: The Agent compacts between turns, and the Run carries on

    @host
    Scenario: Reaching the budget during a Run compacts without ending it
      Given a Session is working with a Context Budget of 400k
      When a turn takes its context past 400k
      Then the Agent compacts before its next model request
      And the same Run carries on after the Compaction

    @host
    Scenario: A context too long for the Model compacts and retries
      Given a Session is working
      When the Model refuses a request because the context is too long
      Then the Agent compacts, giving "the context was too long" as the reason
      And the request is retried in the same Run

  Rule: The context meter measures the context against the budget
    It warns from 85% of the budget. It never shows unknown usage as zero.

    @host
    Scenario: The Host reports the context in tokens, with its window and budget
      Given a Session on a Model with a 1M window has 152k tokens of context
      Then its Usage reads 152k tokens of context, a 1M window and a 400k budget
      And the tokens its last request read from and wrote to the cache

    @web
    Scenario: The meter shows the share of the budget used
      Given a Session has used 152k of its 400k Context Budget
      Then the context meter reads "38%"
      When its context reaches 344k
      Then "86%" is shown as a warning

    @web
    Scenario: Unknown usage is not shown as zero
      Given the Host has not reported usage for the Session
      Then the context meter is absent
      When the Session has just compacted, before its next reply
      Then the context meter reads "Compacted", with an estimate of the context

  Rule: The Transcript marks each Compaction where it happened, with its sizes
    Its reason is kept with the Session, but not shown.

    @web
    Scenario: A Compaction is marked between the Tool Calls around it
      Given the Agent compacted from 401k to 34k at the budget, between two Tool Calls
      Then the Transcript reads "Compacted · 401k → 34k" between them

    @web
    Scenario: A Compaction in progress is shown as it happens
      Given the Agent is compacting
      Then the Transcript reads "Compacting" where it began
      And the context meter reads "Compacting…"

    @host
    Scenario: A Compaction is kept with the Session
      Given a Session compacted at the budget
      When the Host restarts
      Then the Session's Transcript still marks the Compaction, with its sizes
      And its reason is still "at the budget"

  Rule: I can compact a Session now

    @host
    Scenario: Compacting an idle Session
      Given a Session is idle with 236k tokens of context
      When I compact it now
      Then the Agent compacts, giving "you asked" as the reason

    @host
    Scenario: Compacting during a Run happens between turns
      Given a Session is working
      When I compact it now
      Then the Agent compacts when its current turn ends
      And the same Run carries on after the Compaction

    @web
    Scenario: Compact now is unavailable while the Agent is compacting
      Given the Agent is compacting
      When I open the context meter
      Then Compact now is unavailable

  Rule: /compact compacts the Session now, and isn't a Prompt
    A Workbench Command, as in pi and Claude Code: the Agent never reads
    it, and the Session doesn't keep it as a Prompt.

    @host
    Scenario: Sending /compact compacts an idle Session
      Given a Session is idle with 236k tokens of context
      When I prompt "/compact"
      Then the Agent compacts, giving "you asked" as the reason
      And the Session keeps no Prompt "/compact"

    @host
    Scenario: Sending /compact during a Run compacts between turns
      Given a Session is working
      When I prompt "/compact"
      Then the Agent compacts when its current turn ends
      And the same Run carries on after the Compaction
      And nothing waits to be sent

  Rule: Text after /compact says what the summary should keep

    @host
    Scenario: /compact with instructions
      Given a Session is idle with 236k tokens of context
      When I prompt "/compact keep the API decisions"
      Then the Agent compacts, summarising with "keep the API decisions"
      And the Session keeps no Prompt "/compact keep the API decisions"

  Rule: I can stop the Agent compacting, for one Session or for every Session
    A Session that doesn't compact fails when its context outgrows the window.

    @host
    Scenario: A Session that doesn't compact goes past the budget
      Given I have stopped a Session compacting automatically
      When its context passes its Context Budget
      Then the Agent doesn't compact
      And other Sessions still compact at their budget

    @web
    Scenario: The meter measures a Session that doesn't compact against its window
      Given a Session on a Model with a 1M window doesn't compact automatically
      And its context is 560k
      Then the context meter reads "56% · won't compact" as a warning

    @host
    Scenario: Turning compaction off for the Host applies to new Sessions
      Given an open Session that compacts automatically
      When I turn off compacting automatically in Settings
      Then a new Session doesn't compact automatically
      And the open Session still does
