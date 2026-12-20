Feature: Prompt a Session
  To get work done, I ask an Agent to do something in a Project and watch
  it answer, and the work carries on whether or not a window is open.

  Not checked automatically:
    How the conversation looks: my Prompt on the right in a box, the
    Agent's reply as plain text, tool calls as they run. Reviewed on the
    design board ("Prompt a Session").

  Rule: Opening a Session in a Project starts an Agent there

    @host
    Scenario: A new Session is listed under its Project
      Given a Project "~/dev/tally"
      When I open a Session in "~/dev/tally"
      Then the Host lists a Session under "~/dev/tally"
      And its Agent is working in "~/dev/tally"

  Rule: A Session is named by its first Prompt

    @web
    Scenario: The Rail shows the first Prompt as the Session's name
      Given a Session in "~/dev/tally"
      When I prompt "Add a --json flag to tally export"
      Then the Rail lists "Add a --json flag to tally export" under "tally"

  Rule: A Prompt's reply streams into the conversation as the Agent writes it

    @web
    Scenario: The reply appears before the Run settles
      Given a Session in "~/dev/tally"
      And the Agent will reply "I'll add the flag." and then "Done."
      When I prompt "Add a --json flag to tally export"
      Then the conversation shows "I'll add the flag." while the Agent is working
      And the conversation shows "Done." once the Run settles

    @host
    Scenario: The Session is working until the Run settles, then idle
      Given a Session in "~/dev/tally"
      And the Agent will reply "Done." when I let it
      When I prompt "Add a --json flag to tally export"
      Then the Session is working
      When I let the Agent reply
      Then the Session is idle

  Rule: A Session keeps running when its last Client detaches

    @host
    Scenario: Detaching mid-Run doesn't stop the Run
      Given a Session in "~/dev/tally"
      And the Agent will reply "Done." when I let it
      And I prompt "Add a --json flag to tally export"
      When every Client detaches
      And I let the Agent reply
      Then the Session's Event Log ends with the reply "Done."

  Rule: A Client that reattaches catches up on what it missed

    @host
    Scenario: Reattaching replays the Events since its last Sequence
      Given a Session in "~/dev/tally"
      And a Client attached to it that has seen its Events so far
      And the Client detaches
      When the Agent replies "Done." to "Add a --json flag to tally export"
      And the Client reattaches from the last Sequence it saw
      Then the Client receives only the Events it missed, in order
      And the Client's conversation ends with the reply "Done."
