Feature: Use a Terminal
  Interactive shells in a Session's Project, kept by the Host so they
  outlive a closed Canvas or window, and shown in the Canvas.

  Rule: A Terminal runs a shell in the Project and keeps its output across Clients
    @host
    Scenario: Starting a Terminal runs an interactive shell in the Project
      Given a Project at "~/dev/tally"
      When a Client opens a Terminal in "~/dev/tally"
      And the Client writes "echo hello-terminal\n" to the Terminal
      Then the Terminal outputs "hello-terminal"

    @host
    Scenario: Reattaching to a Terminal replays its output while the shell keeps running
      Given a running Terminal in "~/dev/tally" that printed "before-detach"
      When the Client detaches and another Client attaches to the Terminal
      Then the new Client receives "before-detach"
      And the Terminal is still running

    @host
    Scenario: Closing a Terminal stops its shell and removes it from the Project's Terminals
      Given a running Terminal in "~/dev/tally"
      When the Client closes the Terminal
      Then the Terminal is no longer listed for "~/dev/tally"

    @host
    Scenario: A Project can hold several Terminals at once
      Given a Project at "~/dev/tally"
      When a Client opens two Terminals in "~/dev/tally"
      Then "~/dev/tally" lists 2 Terminals

    @host
    Scenario: Resizing a Terminal updates its size without stopping it
      Given a running Terminal in "~/dev/tally"
      When the Client resizes the Terminal to 120 columns by 36 rows
      Then the Terminal is still running

    @host
    Scenario: Renaming a Terminal updates its title
      Given a running Terminal in "~/dev/tally"
      When the Client renames the Terminal to "dev-server"
      Then "~/dev/tally" lists a Terminal named "dev-server"

    @host
    Scenario: Reordering a Project's Terminals keeps their new order
      Given a Project at "~/dev/tally"
      When a Client opens two Terminals in "~/dev/tally"
      And the Client renames the first Terminal to "server"
      And the Client renames the second Terminal to "tests"
      And the Client reorders "~/dev/tally"'s Terminals so "tests" comes first
      Then "~/dev/tally" lists the Terminals in order "tests", "server"

  Rule: The Canvas hosts a Session's Terminals
    @web
    Scenario: Opening the Terminal Tab starts a shell and shows its output
      Given a Session in "~/dev/tally"
      When I open the "Terminal" Tab in the Canvas
      And the Terminal prints "ready-prompt$"
      Then the Terminal shows "ready-prompt$"

    @web
    Scenario: Adding another Terminal switches to it while keeping the first alive
      Given a Session in "~/dev/tally" with the Terminal Tab open
      And the first Terminal printed "first-shell"
      When I open another Terminal
      And the second Terminal prints "second-shell"
      Then the Terminal shows "second-shell"
      When I switch to the first Terminal
      Then the Terminal shows "first-shell"

    @web
    Scenario: Closing a Terminal removes its tab and switches to a neighbour
      Given a Session in "~/dev/tally" with two Terminals open
      When I close the active Terminal
      Then 1 Terminal remains open

    @web
    Scenario: An exited shell shows its exit code and restarts on a keypress
      Given a Session in "~/dev/tally" with the Terminal Tab open
      When the active Terminal exits with code 0
      Then the Terminal shows "exited with code 0"
      When I restart the exited Terminal
      Then the Terminal is running again

    @web
    Scenario: A shell that exits before its Terminal is shown restarts on a keypress
      Given a Session in "~/dev/tally" whose shell exits with code 1 before its Terminal is shown
      Then the Terminal shows "exited with code 1"
      When I restart the exited Terminal
      Then the Terminal is running again

    @web
    Scenario: Option+Backquote opens the Terminal Tab in the Canvas
      Given a Session in "~/dev/tally" with the Canvas closed
      When I press Option+Backquote
      Then the Canvas is open on the "Terminal" Tab

    @web
    Scenario: Double-clicking a Terminal tab renames it
      Given a Session in "~/dev/tally" with the Terminal Tab open
      When I rename the active Terminal to "server"
      Then the Terminal tab is named "server"

    @web
    Scenario: Dragging a Terminal tab reorders the tab strip
      Given a Session in "~/dev/tally" with two Terminals open
      When I drag the second Terminal tab before the first
      Then the second Terminal is first in the tab strip

    @web
    Scenario: F2 renames the focused Terminal tab
      Given a Session in "~/dev/tally" with the Terminal Tab open
      When I focus the active Terminal tab and press F2
      And I type "server" and press Enter
      Then the Terminal tab is named "server"

    @web
    Scenario: Option+Shift+Arrow moves the focused Terminal tab
      Given a Session in "~/dev/tally" with two Terminals open
      When I focus the second Terminal tab and press Option+Shift+Left
      Then the second Terminal is first in the tab strip
