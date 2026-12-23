Feature: Review and finish Changes
  A Session's git repository offers a Changes View in the Canvas to inspect
  diffs, stage or discard files, commit with hooks running, start in its own
  Worktree, and merge back into its Base Branch.

  Rule: A git Project's Changes are reviewed in the Canvas, and staged, unstaged, or discarded per file

    @host
    Scenario: Reading Changes lists staged, unstaged, and untracked files with their diffs
      Given a git repository with a staged change, an unstaged change, and an untracked file
      When a Client reads Changes for that repository
      Then it reports the repository's branch, the staged file, and both unstaged files
      And reading a file's diff returns its old and new contents

    @host
    Scenario: Staging, unstaging, and discarding update the index and working tree
      Given a git repository with an unstaged edit to "src/app.ts" and an untracked file "notes.txt"
      When a Client stages "src/app.ts"
      Then "src/app.ts" is staged and no longer unstaged
      When a Client unstages "src/app.ts"
      Then "src/app.ts" is unstaged again
      When a Client discards "src/app.ts" and "notes.txt"
      Then the repository has no uncommitted Changes

    @host
    Scenario: A folder outside git is reported as not a repository
      Given a plain folder with no git repository
      When a Client reads Changes for that folder
      Then it reports that the folder is not a git repository

    @web
    Scenario: The Changes View stages, unstages, and discards files in the Canvas
      Given a Session in a git repository with staged "src/parse.ts" and unstaged "src/parse.test.ts"
      When I open the "Changes" Tab in the Canvas
      Then I see "src/parse.ts" under Staged and "src/parse.test.ts" under Unstaged
      When I stage "src/parse.test.ts"
      Then "src/parse.test.ts" moves under Staged
      When I unstage "src/parse.ts"
      Then "src/parse.ts" moves under Unstaged
      When I discard "src/parse.ts"
      Then "src/parse.ts" is gone from the Changes View

    @web
    Scenario: A clean repository shows nothing uncommitted, and a non-git folder hides Changes
      Given a Session in a clean git repository ahead of "main"
      When I open the "Changes" Tab in the Canvas
      Then I see "Nothing uncommitted" and the Finish action is available
      When I switch to a Session in a folder that is not a git repository
      Then the Canvas does not offer a "Changes" View

  Rule: Discarding asks first, unless I've said not to

    @web
    Scenario: Discarding a file asks before it's lost
      Given a Session in a git repository with unstaged "src/parse.ts"
      When I open the "Changes" Tab in the Canvas
      And I choose Discard on "src/parse.ts"
      Then a dialog asks "Discard changes to parse.ts?"
      When I cancel
      Then "src/parse.ts" is still under Unstaged
      When I choose Discard on "src/parse.ts"
      And I confirm the discard
      Then "src/parse.ts" is gone from the Changes View

    @web
    Scenario: A new file says it will be deleted
      Given a Session in a git repository with untracked "notes.txt"
      When I open the "Changes" Tab in the Canvas
      And I choose Discard on "notes.txt"
      Then a dialog asks "Delete notes.txt?"

    @web
    Scenario: Discard all asks once for every file
      Given a Session in a git repository with 3 unstaged files
      When I open the "Changes" Tab in the Canvas
      And I choose Discard all
      Then a dialog asks "Discard 3 files?"

    @web
    Scenario: Don't ask again discards at once from then on
      Given a Session in a git repository with unstaged "a.ts" and "b.ts"
      When I open the "Changes" Tab in the Canvas
      And I discard "a.ts" with Don't ask again ticked
      And I choose Discard on "b.ts"
      Then "b.ts" is gone from the Changes View without a dialog
      And Settings shows Ask before discarding off

    @web
    Scenario: Turning Ask before discarding back on in Settings asks again
      Given I have turned off Ask before discarding
      When I turn on Ask before discarding in Settings
      And I choose Discard on a file in the Changes View
      Then a dialog asks before it's lost

    @web
    Scenario: Ask before discarding is kept across a reload
      Given I have turned off Ask before discarding
      When I reload the Workbench
      Then Settings shows Ask before discarding off

  Rule: Committing records only staged Changes and always runs hooks

    @host
    Scenario: Committing records staged Changes and leaves unstaged Changes alone
      Given a git repository with staged "src/a.ts" and unstaged "src/b.ts"
      When a Client commits with message "feat: add a"
      Then HEAD's commit message is "feat: add a" and contains "src/a.ts"
      And "src/b.ts" remains unstaged

    @host
    Scenario: A failing pre-commit hook refuses the Commit and returns its output
      Given a git repository whose pre-commit hook exits 1 with "lint failed"
      And "src/a.ts" is staged
      When a Client commits with message "feat: broken"
      Then the Commit is refused with "lint failed"
      And "src/a.ts" remains staged

    @web
    Scenario: Committing from the Changes View clears the message or shows hook output on failure
      Given a Session in a git repository with staged "src/parse.ts"
      When I open the "Changes" Tab in the Canvas
      And I commit with message "fix: skip blanks" when the hook fails with "eslint error"
      Then I see "eslint error" in the Changes View and the Commit message stays "fix: skip blanks"
      When I commit with message "fix: skip blanks" and the hook passes
      Then the Commit succeeds and the Commit message clears

  Rule: Starting a Session in a git Project defaults to a new Worktree

    @host
    Scenario: Creating a Worktree opens a linked Worktree on a new branch outside the repository
      Given a git repository on "main"
      When a Client creates a Worktree for it on branch "feat/importer"
      Then a linked Worktree exists outside the repository on branch "feat/importer"
      When a Client creates another Worktree with no branch name
      Then a linked Worktree exists on a generated branch name

    @web
    Scenario: The New Session front door defaults to a new Worktree for git Projects
      Given a git Project "~/dev/tally" on branch "main" with branches "main" and "dev"
      When I open New Session for "~/dev/tally"
      Then the tree picker is set to "Worktree" on "main"
      When I choose branch "dev" in the tree picker and send "Split the parser"
      Then a Worktree is created for "~/dev/tally" from "dev" and the Session opens in it

    @web
    Scenario: Turning off New worktree starts the Session in the Project folder directly
      Given a git Project "~/dev/tally" on branch "main" with branches "main" and "dev"
      When I open New Session for "~/dev/tally"
      And I turn off New worktree in the tree picker
      And I send "Check the logs"
      Then no Worktree is created and the Session opens in "~/dev/tally"

  Rule: Finishing a Worktree merges it back into its Base Branch, or aborts cleanly on conflict

    @host
    Scenario: Base Branch resolves offline and remembers an override per repository
      Given a git repository with local branch "main"
      When a Client checks the Base Branch
      Then it resolves to "main"
      When a Client sets the Base Branch to "develop"
      Then it remembers "develop" for that repository
      When a Client clears the Base Branch override
      Then it resolves back to "main"

    @host
    Scenario: Finish reports blockers and merges when ready
      Given a git repository on "main" with a Worktree on "wb/fix" one commit ahead
      When a Client checks Finish for the Worktree while it has an unstaged file
      Then Finish is blocked because the Worktree has uncommitted Changes
      When the unstaged file is discarded
      Then Finish is ready to merge into "main"
      When a Client merges the Worktree into "main"
      Then "main" in the receiving tree contains the Worktree's commit

    @host
    Scenario: A merge conflict aborts cleanly and lists the conflicting files
      Given a git repository on "main" with a Worktree on "wb/clash" that both edited "src/a.ts"
      When a Client merges the Worktree into "main"
      Then the merge is aborted with "src/a.ts" listed as conflicting
      And the receiving tree is left clean on "main"

    @web
    Scenario: The Finish dialog shows readiness, merges, or lists conflicts
      Given a Session in a Worktree "wb/calm-cedar" ahead of Base Branch "main"
      When I open the "Changes" Tab in the Canvas
      And I edit the Base Branch to "release"
      Then the Base Branch chip shows "release"
      When I open the Finish dialog and merge
      Then the Finish dialog confirms it merged into "release"
