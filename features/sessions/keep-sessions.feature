Feature: Keep Sessions across Host restarts
  A Session outlives the Host that ran it (adr/0010). When the Host stops
  and starts again, its Sessions are listed as they were, and each Agent
  picks up where it left off when it is next used.

  Not checked automatically:
    pi remembering a resumed Session's conversation. `pnpm smoke` checks it
    on the pinned pi, which the Fake Runtime can't.

  Rule: A restarted Host has every Session as it was

    @host
    Scenario: The Sessions and their conversations come back
      Given a Session in "~/dev/tally" where I asked "Add a --json flag" and the Agent replied "Done."
      When the Host restarts
      Then the Host lists the Session named "Add a --json flag"
      And its conversation shows "Add a --json flag" and "Done."

    @host
    Scenario: A restart starts no Agents
      Given a Session in "~/dev/tally" where I asked "Add a --json flag" and the Agent replied "Done."
      When the Host restarts
      Then no Agent has been started

  Rule: A restored Session's Agent resumes when it is next used

    @host
    Scenario: Prompting a restored Session resumes its Agent
      Given a Session in "~/dev/tally" where I asked "Add a --json flag" and the Agent replied "Done."
      And the Host restarts
      When I prompt the Session with "Now add --csv"
      Then the Agent resumed the Session in "~/dev/tally"
      And the Agent receives "Now add --csv"

    @host
    Scenario: A Session the Agent Runtime can't resume stays readable
      Given a Session in "~/dev/tally" where I asked "Add a --json flag" and the Agent replied "Done."
      And the Host restarts on an Agent Runtime that can't resume it
      When I prompt the Session with "Now add --csv"
      Then I'm told the Session's Agent can't be resumed
      And its conversation shows "Add a --json flag" and "Done."

  Rule: A Run the Host stopped in ends Interrupted, and what waited still waits

    @host
    Scenario: A Run cut off by a restart ends Interrupted
      Given a Session in "~/dev/tally" whose Agent is working
      When the Host restarts
      Then the Session is idle
      And its conversation ends Interrupted

    @host
    Scenario: Waiting Prompts go after my next Prompt
      Given a Session in "~/dev/tally" whose Agent is working
      And I steer with "Use the existing row builder"
      And I queue "Also update the README"
      When the Host restarts
      Then "Use the existing row builder" and "Also update the README" are waiting as queued
      When I prompt the Session with "Start with the tests"
      And the Run settles
      Then the Agent receives "Start with the tests", "Use the existing row builder" and "Also update the README" in that order

    @web
    Scenario: The Transcript marks where a restart cut a Run off
      Given a Session whose Run the Host's restart interrupted
      When I open the Session
      Then the Transcript ends "Interrupted"
