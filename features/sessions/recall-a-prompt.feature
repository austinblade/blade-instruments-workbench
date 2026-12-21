Feature: Recall a Prompt
  Asking again, or asking nearly the same thing, shouldn't mean typing it
  again. ↑ in an empty Composer brings back my earlier Prompts in this
  Session, newest first, to send as they were or to change first.

  Not checked automatically:
    How the hint under the Composer looks.
    Reviewed on the design board ("A richer Composer").

  Rule: ↑ in an empty Composer brings back this Session's Prompts, newest first

    @web
    Scenario: ↑ brings back my last Prompt
      Given a Session I prompted "Add a --json flag to export", then "and the header row too"
      When I press ArrowUp in the empty Composer
      Then the Composer reads "and the header row too"
      And the Composer says "↑ earlier · ↓ later · 1 of 2"

    @web
    Scenario: ↑ again goes further back, and ↓ comes forward
      Given a Session I prompted "Add a --json flag to export", then "and the header row too"
      When I press ArrowUp in the empty Composer
      And I press ArrowUp
      Then the Composer reads "Add a --json flag to export"
      When I press ArrowDown
      Then the Composer reads "and the header row too"

    @web
    Scenario: Past the newest, the Composer is empty again
      Given a Session I prompted "Add a --json flag to export"
      When I press ArrowUp in the empty Composer
      And I press ArrowDown
      Then the Composer is empty

    @web
    Scenario: Past the oldest, ↑ stays on it
      Given a Session I prompted "Add a --json flag to export"
      When I press ArrowUp in the empty Composer
      And I press ArrowUp
      Then the Composer reads "Add a --json flag to export"

    @web
    Scenario: The same Prompt twice in a row comes back once
      Given a Session I prompted "go on", then "go on" again
      When I press ArrowUp in the empty Composer
      Then the Composer says "↑ earlier · ↓ later · 1 of 1"

    @web
    Scenario: ↑ doesn't replace what I'm writing
      Given a Session I prompted "Add a --json flag to export"
      When I type "and the header" in the Composer
      And I press ArrowUp
      Then the Composer reads "and the header"

    @web
    Scenario: A Session with no Prompts has nothing to recall
      Given a Session
      When I press ArrowUp in the empty Composer
      Then the Composer is empty

  Rule: A recalled Prompt is mine to send or change

    @web
    Scenario: Sending a recalled Prompt prompts it again
      Given a Session I prompted "Run the tests again"
      When I press ArrowUp in the empty Composer
      And I press Enter
      Then the Session is prompted "Run the tests again"

    @web
    Scenario: Once I change it, the arrows move in my text
      Given a Session I prompted "Add a --json flag to export", then "and the header row too"
      When I press ArrowUp in the empty Composer
      And I type " please" in the Composer
      And I press ArrowUp
      Then the Composer reads "and the header row too please"

    @web
    Scenario: A recalled Prompt brings back its attachments
      Given a Session I prompted "Match this order" with "header.png" and "expected.csv"
      When I press ArrowUp in the empty Composer
      Then the Composer reads "Match this order"
      And the Composer has "header.png" attached, as an image
      And the Composer has "expected.csv" attached, as text

    @web
    Scenario: A recalled skill doesn't open the Skills list
      Given the Host has the skill "tdd"
      And a Session I prompted "/tdd"
      When I press ArrowUp in the empty Composer
      Then the Composer reads "/tdd"
      And the Skills list is closed

  Rule: Only this Session's own Prompts come back, however long ago

    @web
    Scenario: Another Session's Prompts aren't recalled
      Given a Session I prompted "Add a --json flag to export"
      When I start a Session
      And I press ArrowUp in the empty Composer
      Then the Composer is empty

    @web
    Scenario: A Prompt sent while the Agent worked is recalled too
      Given a Session whose Agent is working on "Add a --json flag to export"
      When I steer it with "use jsonl, not an array"
      And the Run settles
      And I press ArrowUp in the empty Composer
      Then the Composer reads "use jsonl, not an array"

    @web
    Scenario: Prompts from before I opened the Workbench are recalled
      Given a Session I prompted "Add a --json flag to export"
      When I open the Workbench again
      And I press ArrowUp in the empty Composer
      Then the Composer reads "Add a --json flag to export"
