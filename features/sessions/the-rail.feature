Feature: Keep my Sessions in the Rail
  The Rail lists my Sessions by Project, with each one's Status. I pin the
  ones I come back to, rename, stop, archive and delete them, and filter to
  find one. What I change is kept on the Host, so every window sees it.

  Not checked automatically:
    How the Rail looks: its marks, menus, rename field and confirmation.
    Reviewed on the design board ("Prompt a Session", its Rail tweak).

  Rule: The Rail lists Sessions under their Project, most recent first

    @web
    Scenario: Sessions are listed under their Project, most recent first
      Given Sessions "fix the importer" then "add a --json flag" in "~/dev/tally"
      When I open the Workbench
      Then the Rail lists "add a --json flag" then "fix the importer" under "tally"

    @web
    Scenario: A folded Project shows how many Sessions it holds
      Given 3 Sessions in "~/dev/scratch"
      When I open the Workbench
      Then the Rail shows "scratch" folded, holding 3 Sessions

  Rule: A Worktree's Sessions sit inside its repository, under its branch

    @host
    Scenario: The Host lists a Worktree's Sessions with their repository
      Given a Worktree of "~/dev/tally" on branch "wb/quiet-stone"
      And a Session in that Worktree
      When a Client lists Sessions
      Then the Session's Project is "~/dev/tally" on branch "wb/quiet-stone"

    @web
    Scenario: Worktree Sessions are listed in the repository's Project
      Given a Session "Update the README" in "~/dev/tally"
      And a Session "Parse dates" in a Worktree of "~/dev/tally" on "wb/quiet-stone"
      When I open the Workbench
      Then the Rail lists one Project, "tally"
      And "tally" lists "Update the README", then "wb/quiet-stone" holding "Parse dates"

    @web
    Scenario: Filtering by a branch finds its Sessions
      Given a Session "Parse dates" in a Worktree of "~/dev/tally" on "wb/quiet-stone"
      When I filter the Rail for "quiet"
      Then the Rail lists "Parse dates" under "tally"

  Rule: Each Session in the Rail shows its Status

    @web
    Scenario: A Session waiting on a Question shows it is blocked
      Given a Session in "~/dev/tally" whose Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      When I open the Workbench
      Then the Rail shows that Session as blocked

  Rule: A pinned Session sits under Pinned, and under its Project too

    @web
    Scenario: Pinning a Session lists it under Pinned
      Given a Session "fix the importer" in "~/dev/tally"
      When I pin it from the Rail
      Then the Rail lists "fix the importer" under Pinned
      And under "tally"

    @host
    Scenario: A pin is kept across Host restarts
      Given a pinned Session in "~/dev/tally"
      When the Host restarts
      Then the Session is pinned

  Rule: Renaming a Session replaces the name its first Prompt gave it

    @host
    Scenario: A renamed Session keeps its name
      Given a Session named by its first Prompt "fix the importer"
      When I rename it "CSV importer: quoted newlines"
      And I prompt "and the header row too"
      Then the Session is named "CSV importer: quoted newlines"

    @web
    Scenario: Escape keeps the name
      Given a Session "fix the importer" in "~/dev/tally"
      When I start renaming it in the Rail, type "something else" and press Escape
      Then the Rail lists "fix the importer" under "tally"

  Rule: A working or blocked Session can be stopped from the Rail

    @web
    Scenario: Stopping from the Rail stops the Run
      Given a Session in "~/dev/tally" whose Agent is working
      When I stop it from the Rail
      Then the Session is idle

    @web
    Scenario: An idle Session offers no Stop
      Given a Session "fix the importer" in "~/dev/tally"
      When I open its menu in the Rail
      Then the menu offers no Stop

  Rule: Archiving takes a Session out of the Rail without losing it

    @host
    Scenario: Archiving stops a working Session and unpins it
      Given a pinned Session in "~/dev/tally" whose Agent is working
      When I archive it
      Then the Session is idle
      And it is archived and not pinned

    @web
    Scenario: An archived Session is found by filtering, and restored
      Given an archived Session "csv export column order" in "~/dev/tally"
      When I filter the Rail for "csv"
      And I open "1 archived"
      And I restore "csv export column order"
      Then the Rail lists "csv export column order" under "tally"

  Rule: Deleting asks first, then removes the Session from the Host for good

    @web
    Scenario: Cancelling keeps the Session
      Given a Session "fix the importer" in "~/dev/tally"
      When I delete it from the Rail and cancel
      Then the Rail lists "fix the importer" under "tally"

    @host
    Scenario: A deleted Session is gone, even after a restart
      Given a Session in "~/dev/tally" whose Agent is working
      When I delete it
      Then its Agent is stopped
      And the Host doesn't list it after it restarts

  Rule: A Project's menu archives or deletes all its Sessions, never its folder

    @host
    Scenario: Deleting a Project's Sessions leaves its files
      Given 2 Sessions in "~/dev/scratch"
      When I delete the Sessions in "~/dev/scratch"
      Then the Host lists no Sessions in "~/dev/scratch"
      And "~/dev/scratch" and its files are still there

    @host
    Scenario: A Project's menu acts on its Worktrees' Sessions too
      Given a Session in "~/dev/tally" and one in a Worktree of it
      When I archive the Sessions in "~/dev/tally"
      Then the Host lists no Sessions in "~/dev/tally" or its Worktrees

  Rule: Filtering matches Session and Project names

    @web
    Scenario: Filtering shows only the matches
      Given a Session "fix the csv importer" in "~/dev/tally"
      And a Session "rename Ledger to Book" in "~/dev/tally"
      And a Session "tidy notes" in "~/dev/csv-tools"
      When I filter the Rail for "csv"
      Then the Rail lists "fix the csv importer" under "tally"
      And "tidy notes" under "csv-tools"
      And not "rename Ledger to Book"

  Rule: What one window changes, every window sees

    @host
    Scenario: A rename reaches the other Clients
      Given a Session in "~/dev/tally" and two Clients attached to the Host
      When the first Client renames it "CSV importer"
      Then the second Client lists it as "CSV importer"
