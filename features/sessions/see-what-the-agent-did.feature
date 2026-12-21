Feature: See what the Agent did
  An Agent reads, searches, runs commands and changes files on its way to
  a reply. I see what it changed as a diff, how a command ended, and the
  output of anything I want to check, without its reading burying the
  conversation.

  Not checked automatically:
    How a Tool Call, a diff and a run of Tool Calls look, in light and dark.
    Reviewed on the design board ("See what the Agent did").

  Rule: A command's output streams while it runs, and the end of it shows

    @host
    Scenario: A command's output streams to the Session
      Given the Agent is running "pnpm test", which has printed "✓ export"
      When it prints "✓ cli"
      Then the Session's Tool Call "pnpm test" is running, with output "✓ export\n✓ cli"

    @host
    Scenario: Only a command's final output is kept
      Given the Agent ran "pnpm test", which printed "✓ export" then "✓ cli"
      When the Host restarts
      Then the Session's Tool Call "pnpm test" is done, with output "✓ export\n✓ cli"

    @host
    Scenario: A command that was stopped keeps the output it had
      Given the Agent is running "pnpm test", which has printed "✓ export"
      When I stop the Run
      And the Host restarts
      Then the Session's Tool Call "pnpm test" is stopped, with output "✓ export"

    @host
    Scenario: A command the Host stopped in keeps the output it had
      Given the Agent is running "pnpm test", which has printed "✓ export"
      When the Host restarts
      Then the Session's Tool Call "pnpm test" is stopped, with output "✓ export"

    @host
    Scenario: A Tool Call is kept with how long it took
      Given the Agent ran "pnpm test", which took 3 seconds
      When the Host restarts
      Then the Session's Tool Call "pnpm test" took 3 seconds

    @web
    Scenario: A running command shows the newest of its output
      Given a Session whose Agent is running "pnpm test", which has printed 40 lines
      Then the Tool Call "pnpm test" is open, showing line 40

    @web
    Scenario: A command that succeeded folds, its output a click away
      Given a Session whose Agent ran "pnpm build", which printed "built in 2s"
      Then the Tool Call "pnpm build" is folded
      When I open the Tool Call "pnpm build"
      Then it reads "built in 2s"

  Rule: A failed command stays open, and says how it ended

    @web
    Scenario: A failed command says its exit code
      Given a Session whose Agent ran "pnpm test", which failed with exit code 1, printing "1 failed"
      Then the Tool Call "pnpm test" is open, reading "1 failed"
      And it says "Exit 1"

    @web
    Scenario: Copy takes a command's output
      Given a Session whose Agent ran "pnpm test", which failed with exit code 1, printing "1 failed"
      When I choose the Tool Call's Copy
      Then the clipboard holds "1 failed"

    @host
    Scenario: A command's exit code is kept with the Tool Call
      Given the Agent ran "pnpm test", which failed with exit code 1
      Then the Session's Tool Call "pnpm test" failed with exit code 1

  Rule: A change to a file shows as a diff

    @web
    Scenario: An edit shows what it changed
      Given a Session whose Agent edited "src/export.ts":
        """
        @@ -13,1 +13,2 @@
        -  writeCsv(rows)
        +  if (format === "json") writeJson(rows)
        +  else writeCsv(rows)
        """
      Then the Tool Call "src/export.ts" says "+2 −1"
      And its diff removes line 13 "writeCsv(rows)"
      And its diff adds line 14 "else writeCsv(rows)"

    @web
    Scenario: A new file shows every line added
      Given a Session whose Agent wrote "test/export-json.test.ts" with 24 lines
      Then the Tool Call "test/export-json.test.ts" says "+24"
      And its diff adds lines 1 to 24

    @web
    Scenario: An edit that failed shows why, not a diff
      Given a Session whose Agent's edit of "src/export.ts" failed with "oldText not found"
      Then the Tool Call "src/export.ts" is open, reading "oldText not found"
      And it has no diff

    @host
    Scenario: An edit's change is kept with the Tool Call
      Given the Agent edited "src/export.ts", adding 2 lines and removing 1
      When the Host restarts
      Then the Session's Tool Call "src/export.ts" changed "src/export.ts" by "+2 −1"

  Rule: A read shows the file, highlighted by its language

    @web
    Scenario: A read shows what the Agent read
      Given a Session whose Agent read "src/cli.ts", getting "import { exportRows } from './export.ts'"
      When I open the Tool Call "src/cli.ts"
      Then it shows "import { exportRows } from './export.ts'", highlighted as "ts"

  Rule: Reading, searching and running fold into one line; changes stand on their own

    @web
    Scenario: Tool Calls in a row fold into one line that counts them
      Given a Session whose Agent read "src/export.ts", searched "writeCsv", read "src/cli.ts" and read "src/csv.ts"
      Then the Transcript shows "Read 3 files · ran 1 search", folded

    @web
    Scenario: A run of Tool Calls opens to list them
      Given a Session whose Agent read "src/export.ts", searched "writeCsv", read "src/cli.ts" and read "src/csv.ts"
      When I open "Read 3 files · ran 1 search"
      Then it lists "src/export.ts", "writeCsv", "src/cli.ts" and "src/csv.ts"

    @web
    Scenario: A failure in a run is counted
      Given a Session whose Agent read "src/export.ts", then ran "pnpm test", which failed with exit code 1
      Then the Transcript shows "Read 1 file · ran 1 command · 1 failed", folded

    @web
    Scenario: A change ends a run
      Given a Session whose Agent read "src/export.ts", read "src/cli.ts", edited "src/export.ts" and read "src/csv.ts"
      Then the Transcript shows "Read 2 files", then the edit of "src/export.ts", then the read of "src/csv.ts"

    @web
    Scenario: A Tool Call on its own isn't folded into a run
      Given a Session whose Agent read "src/export.ts", then replied "Done."
      Then the Transcript shows the read of "src/export.ts", then the Message

    @web
    Scenario: The Tool Call in flight shows under its run
      Given a Session whose Agent read "src/export.ts" and "src/cli.ts", and is running "pnpm test"
      Then the Transcript shows "Read 2 files", folded
      And under it the Tool Call "pnpm test", running

  Rule: Any other tool shows its name and its output

    @web
    Scenario: A tool the Workbench doesn't know shows as it is
      Given a Session whose Agent used "todo_write" on "3 todos", which returned "saved"
      When I open the Tool Call "3 todos"
      Then it reads "saved"
