Feature: Name Sessions and Worktrees
  A Session starts out named by its whole first Prompt, and its Worktree by
  two random words, so finding last week's work means opening things until
  I hit it. Once the Agent has done some of the work it knows what the
  Session is about: it gives the Session a Title, and the Worktree's branch
  takes its name from that. A name I type is always mine.

  Not checked automatically:
    How good a Title is: the model's to write.
    That pi's Title never enters the Agent's memory, and that a Prompt sent
    meanwhile stops it: adapters/pi's own tests check that.

  Rule: When its first Run settles, the Agent gives a Session a Title

    @host
    Scenario: The Title takes the place of the first Prompt
      Given a Session in "~/dev/tally"
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag to tally export"
      Then the Session is named "Export as JSON"

    @web
    Scenario: The Rail lists a Session by its Title
      Given a Session in "~/dev/tally"
      When I prompt "Add a --json flag to tally export"
      And the Agent titles it "Export as JSON"
      Then the Rail lists "Export as JSON" under "tally"

    @host
    Scenario: A Session is titled once
      Given a Session in "~/dev/tally"
      And the Agent will title it "Export as JSON"
      And the Agent will title it "Header rows"
      When I prompt "Add a --json flag"
      And the Session is named "Export as JSON"
      And I prompt "and the header row too"
      Then the Agent was asked for 1 Title
      And the Session is still named "Export as JSON"

    @host
    Scenario: Without a Title it keeps its name, and the next Run asks again
      Given a Session in "~/dev/tally"
      And the Agent can't title it
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Agent was asked for 1 Title
      And the Session is named "Add a --json flag"
      When I prompt "and the header row too"
      Then the Session is named "Export as JSON"

    @host
    Scenario: A Run I stopped asks for none
      Given a Session in "~/dev/tally" whose Agent is working
      When I stop the Run
      Then the Agent wasn't asked for a Title

    @host
    Scenario: A Subagent is not titled
      Given a Session whose Agent delegated to "scout"
      When "scout" settles
      Then "scout" wasn't asked for a Title

    @host
    Scenario: A Title is kept across Host restarts
      Given a Session in "~/dev/tally"
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      And the Session is named "Export as JSON"
      And the Host restarts
      Then the Session is still named "Export as JSON"

  Rule: A name I typed always wins

    @host
    Scenario: A Session I renamed is not titled
      Given a Session in "~/dev/tally"
      When I rename it "JSON export"
      And I prompt "Add a --json flag"
      Then the Agent wasn't asked for a Title
      And the Session is named "JSON export"

    @host
    Scenario: Renaming it while the Agent chooses a Title keeps my name
      Given a Session in "~/dev/tally"
      And the Agent will title it "Export as JSON" when I let it
      When I prompt "Add a --json flag"
      And the Agent was asked for 1 Title
      And I rename it "JSON export"
      And I let the Agent title it
      Then the Session is named "JSON export"

  Rule: A Worktree takes its name from the first Session titled in it

    @host
    Scenario: Its generated branch is renamed, and its folder is not
      Given a Worktree of "~/dev/tally" on branch "wb/quiet-stone"
      And a Session in that Worktree
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Session's Project is "~/dev/tally" on branch "wb/export-json"
      And that Worktree's folder is on branch "wb/export-json"

    @host
    Scenario: A branch named by hand is left alone
      Given a Worktree of "~/dev/tally" on branch "feat/importer"
      And a Session in that Worktree
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Session is named "Export as JSON"
      And that Worktree's folder stays on branch "feat/importer"

    @host
    Scenario: A pushed branch is left alone
      Given a Worktree of "~/dev/tally" on branch "wb/quiet-stone"
      And its branch has been pushed
      And a Session in that Worktree
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Session is named "Export as JSON"
      And that Worktree's folder stays on branch "wb/quiet-stone"

    @host
    Scenario: A name already taken gets a number
      Given a Worktree of "~/dev/tally" on branch "wb/quiet-stone"
      And "~/dev/tally" has a branch "wb/export-json"
      And a Session in that Worktree
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Session's Project is "~/dev/tally" on branch "wb/export-json-2"

    @host
    Scenario: It waits while another Session works there
      Given a Worktree of "~/dev/tally" on branch "wb/quiet-stone"
      And another Session working in that Worktree
      And a Session in that Worktree
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Session is named "Export as JSON"
      And that Worktree's folder stays on branch "wb/quiet-stone"
      When the other Session's Run settles
      Then the Session's Project is "~/dev/tally" on branch "wb/export-json"

  Rule: Name Sessions automatically, in Settings › General, turns it on and off

    @host
    Scenario: Off, the Agent isn't asked for a Title
      Given Name Sessions automatically is off
      And a Session in "~/dev/tally"
      And the Agent will title it "Export as JSON"
      When I prompt "Add a --json flag"
      Then the Agent wasn't asked for a Title
      And the Session is named "Add a --json flag"

    @host
    Scenario: The Host keeps it across a restart
      Given Name Sessions automatically is off
      When the Host restarts
      Then the Host has Name Sessions automatically off

    @web
    Scenario: It is on until I turn it off
      When I open Settings at "General"
      Then Name Sessions automatically is on

    @web
    Scenario: Turning it off tells the Host
      When I open Settings at "General"
      And I turn off Name Sessions automatically
      Then the Host doesn't name Sessions
