Feature: Steer a Run
  While the Agent works, I can redirect it, line up what comes next, or stop
  it, without waiting for the Run to settle.

  Not checked automatically:
    How the Composer and the waiting Prompts look. Reviewed on the design
    board ("Steer a Run").
    Removing one waiting Prompt clears the Agent's queue and sends the rest
    again in order; a Prompt delivered in between is not lost or repeated.
    Checked against pi when the pi adapter lands (Phase 2).

  Rule: While the Agent works, a Prompt steers it after the current tool call

    @host
    Scenario: A steering Prompt reaches the Agent before the Run settles
      Given a Session in "~/dev/tally" whose Agent is working
      When I steer with "Use the existing row builder"
      Then the Agent receives "Use the existing row builder" before the Run settles
      And the Conversation shows "Use the existing row builder" as steered

  Rule: A queued Prompt waits until the Run settles

    @host
    Scenario: A queued Prompt starts the next Run
      Given a Session in "~/dev/tally" whose Agent is working
      When I queue "Also update the README"
      And the Run settles
      Then the Agent receives "Also update the README"
      And the Session is working

    @web
    Scenario: Sending in the Composer while the Agent works queues the Prompt
      Given a Session in "~/dev/tally" whose Agent is working
      When I write "Also update the README" in the Composer
      And I press Enter
      Then the Document lists "Also update the README" as queued

  Rule: A waiting Prompt can be removed until it's delivered

    @host
    Scenario: A removed Prompt never reaches the Agent, and the rest keep their order
      Given a Session in "~/dev/tally" whose Agent is working
      And I queue "First"
      And I queue "Second"
      And I queue "Third"
      When I remove "Second"
      And the Agent works through what is waiting
      Then the Agent receives "First" then "Third"
      And the Agent never receives "Second"

  Rule: Stop ends the Run, and waiting Prompts come back to the Composer

    @host
    Scenario: Stopping ends the Run and sends nothing that was waiting
      Given a Session in "~/dev/tally" whose Agent is working
      And I queue "Also update the README"
      When I stop the Run
      Then the Run settles as stopped
      And the Agent never receives "Also update the README"

    @web
    Scenario: Stopped Prompts come back to the Composer
      Given a Session in "~/dev/tally" whose Agent is working
      And I have queued "Also update the README"
      When I press Stop
      Then the Composer holds "Also update the README"
      And the Transcript ends "Stopped"

    @web
    Scenario: While the Agent works, the Composer's one button stops it until I write
      Given a Session in "~/dev/tally" whose Agent is working
      Then the Composer offers "Stop"
      When I write "Also update the README" in the Composer
      Then the Composer offers "Send"
