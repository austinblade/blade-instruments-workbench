Feature: Suggest a Prompt
  Often I know what I'll say next before I've read the whole reply: "commit
  this", "go ahead", "run the tests". When a Run settles, the Agent guesses
  my next Prompt and the empty Composer shows it as its placeholder. Tab
  takes it, and Enter sends it, as with anything I write. I can turn
  guessing off, so it costs nothing.

  Not checked automatically:
    How the guess and its Tab hint look in the Composer.
    Reviewed on the design board ("Suggested Prompt").
    That pi's guess skips a Run whose last reply failed, and never enters
    the Agent's memory: adapters/pi's own tests check that.

  Rule: A Run that settles on its own offers a Suggested Prompt

    @host
    Scenario: The Agent's guess is offered when its Run settles
      Given a Session in "~/dev/tally"
      And the Agent will guess "commit this"
      When I prompt "Add a --json flag"
      Then the Session suggests "commit this"

    @host
    Scenario: A guess the Agent can't make offers nothing
      Given a Session in "~/dev/tally"
      And the Agent can't guess
      When I prompt "Add a --json flag"
      Then the Agent was asked for a guess
      And the Session suggests nothing

    @web
    Scenario: The empty Composer shows it
      Given a Session whose Run settled, suggesting "commit this"
      Then the Composer suggests "commit this"

  Rule: Only a Run that settles of its own accord, with nothing waiting, offers one

    @host
    Scenario: A Run I stopped offers none
      Given a Session in "~/dev/tally" whose Agent is working
      And the Agent will guess "commit this"
      When I stop the Run
      Then the Agent wasn't asked for a guess

    @host
    Scenario: A queued Prompt goes first, and only its Run offers one
      Given a Session in "~/dev/tally" whose Agent is working
      And the Agent will guess "commit this"
      When I queue "and the header row too"
      And the Agent works through what is waiting
      Then the Agent was asked for 1 guess
      And the Session suggests "commit this"

    @host
    Scenario: A Subagent's Run offers none
      Given a Session whose Agent delegated to "scout"
      And the Agent will guess "commit this"
      When "scout" settles
      Then "scout" wasn't asked for a guess

    @web
    Scenario: Nothing is offered while the Agent works
      Given a Session whose Run settled, suggesting "commit this"
      When I prompt "run the tests"
      Then the Composer suggests nothing

  Rule: Only I send it: Tab or → takes it into the Composer

    @web
    Scenario: Tab takes it
      Given a Session whose Run settled, suggesting "commit this"
      When I press Tab in the empty Composer
      Then the Composer reads "commit this"
      And nothing more is prompted

    @web
    Scenario: → takes it too
      Given a Session whose Run settled, suggesting "commit this"
      When I press ArrowRight in the empty Composer
      Then the Composer reads "commit this"

    @web
    Scenario: Enter on the empty Composer sends nothing
      Given a Session whose Run settled, suggesting "commit this"
      When I press Enter in the empty Composer
      Then nothing more is prompted

    @web
    Scenario: Taken, Enter sends it as my Prompt
      Given a Session whose Run settled, suggesting "commit this"
      When I press Tab in the empty Composer
      And I press Enter
      Then the Session is prompted "commit this" once

  Rule: Typing hides it, and Esc dismisses it

    @web
    Scenario: Typing hides it, and clearing the Composer brings it back
      Given a Session whose Run settled, suggesting "commit this"
      When I type "and" in the Composer
      Then the Composer suggests nothing
      When I clear the Composer
      Then the Composer suggests "commit this"

    @web
    Scenario: Esc dismisses it for good
      Given a Session whose Run settled, suggesting "commit this"
      When I press Escape in the empty Composer
      Then the Composer suggests nothing
      When I type "and" in the Composer
      And I clear the Composer
      Then the Composer still suggests nothing

  Rule: It is gone when the next Run starts, and never kept

    @host
    Scenario: The next Run takes it away
      Given a Session in "~/dev/tally"
      And the Agent will guess "commit this"
      When I prompt "Add a --json flag"
      And the Session suggests "commit this"
      And I prompt "run the tests"
      Then the Session suggests nothing

    @host
    Scenario: A guess that comes after the next Run started isn't offered
      Given a Session in "~/dev/tally"
      And the Agent will guess "commit this" when I let it
      When I prompt "Add a --json flag"
      And the Agent was asked for a guess
      And I prompt "run the tests"
      And I let the Agent guess
      Then the Session suggests nothing

    @host
    Scenario: A restarted Host offers none
      Given a Session in "~/dev/tally"
      And the Agent will guess "commit this"
      When I prompt "Add a --json flag"
      And the Session suggests "commit this"
      And the Host restarts
      Then the Session suggests nothing

  Rule: Suggest a next Prompt, in Settings › General, turns guessing on and off

    @host
    Scenario: Off, the Agent isn't asked for a guess
      Given Suggest a next Prompt is off
      And a Session in "~/dev/tally"
      And the Agent will guess "commit this"
      When I prompt "Add a --json flag"
      Then the Agent wasn't asked for a guess

    @host
    Scenario: The Host keeps it across a restart
      Given Suggest a next Prompt is off
      When the Host restarts
      Then the Host has Suggest a next Prompt off

    @web
    Scenario: It is on until I turn it off
      When I open Settings at "General"
      Then Suggest a next Prompt is on

    @web
    Scenario: Turning it off tells the Host
      When I open Settings at "General"
      And I turn off Suggest a next Prompt
      Then the Host doesn't suggest Prompts
