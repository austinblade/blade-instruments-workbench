Feature: Keyboard and search
  A person wants to jump to any Session, Project, or action from the keyboard
  and move back and forward through where they have been, without leaving the
  keys.

  Rule: Cmd+K opens the Search palette from anywhere in the Workbench

    @web
    Scenario: Opening the Search palette with Cmd+K while typing in the Composer
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Composer is focused
      When I press Cmd+K
      Then the Search palette is open

    @web
    Scenario: Opening the Search palette from the Rail and closing with Escape
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I click the Search button in the Rail
      Then the Search palette is open
      When I press Escape in the Search palette
      Then the Search palette is closed

    @web
    Scenario: With nothing typed, the Search palette shows recent Sessions and actions
      Given a Session "fix the importer" in "~/dev/tally"
      And a Session "csv delimiter edge cases" in "~/dev/tally"
      When I press Cmd+K
      Then the Search palette lists "fix the importer"
      And the Search palette lists "csv delimiter edge cases"
      And the Search palette lists "New Session"
      And the Search palette lists "Settings"

  Rule: Searching matches active Sessions, archived Sessions, Projects, and actions

    @web
    Scenario: Finding an active Session and opening it with Enter
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "wire keyboard shortcuts" in "~/dev/workbench"
      When I press Cmd+K
      And I type "keyb" in the Search palette
      And I press Enter in the Search palette
      Then the Search palette is closed
      And the open Session is "wire keyboard shortcuts"

    @web
    Scenario: Finding an archived Session in the Search palette
      Given a Session "fix the importer" in "~/dev/tally" is open
      And an archived Session "importer benchmark" in "~/dev/tally"
      When I press Cmd+K
      And I type "bench" in the Search palette
      Then the Search palette lists "importer benchmark" as "Archived"
      When I press Enter in the Search palette
      Then the open Session is "importer benchmark"

    @web
    Scenario: Picking a Project starts a New Session in that Project
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "wire keyboard shortcuts" in "~/dev/workbench"
      When I press Cmd+K
      And I type "workbench" in the Search palette
      And I choose the Project "workbench" in the Search palette
      Then the New Session front door is open for "~/dev/workbench"

    @web
    Scenario: Running an action from the Search palette
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I press Cmd+K
      And I type "settings" in the Search palette
      And I press Enter in the Search palette
      Then the Search palette is closed
      And Settings is open

    @web
    Scenario: When nothing matches, the Search palette says so
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I press Cmd+K
      And I type "zzzznotfound" in the Search palette
      Then the Search palette says no matches for "zzzznotfound"

  Rule: Arrow keys move through Search palette results

    @web
    Scenario: Moving the selection with ArrowDown and ArrowUp
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "importer benchmark" in "~/dev/tally"
      When I press Cmd+K
      And I type "importer" in the Search palette
      And I press ArrowDown in the Search palette
      And I press ArrowUp in the Search palette
      And I press Enter in the Search palette
      Then the Search palette is closed
      And the open Session is "importer benchmark"

  Rule: Shortcuts reach the Workbench's main actions from the keyboard

    @web
    Scenario: Cmd+, opens and closes Settings
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I press Cmd+,
      Then Settings is open
      When I press Cmd+, again
      Then Settings is closed

    @web
    Scenario: Cmd+N opens the New Session front door
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I press Cmd+N
      Then the New Session front door is open

    @web
    Scenario: Cmd+B hides and shows the Rail
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I press Cmd+B
      Then the Rail is hidden
      When I press Cmd+B again
      Then the Rail is shown

  Rule: Back and Forward move through visited Sessions and views

    @web
    Scenario: Going back and forward with the Rail buttons
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "csv delimiter edge cases" in "~/dev/tally"
      When I open "csv delimiter edge cases" from the Rail
      And I click Back in the Rail
      Then the open Session is "fix the importer"
      When I click Forward in the Rail
      Then the open Session is "csv delimiter edge cases"

    @web
    Scenario: Back and Forward are disabled at the ends of history
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "csv delimiter edge cases" in "~/dev/tally"
      Then Back in the Rail is disabled
      And Forward in the Rail is disabled
      When I open "csv delimiter edge cases" from the Rail
      Then Back in the Rail is enabled
      And Forward in the Rail is still disabled

    @web
    Scenario: Going back and forward with Cmd+[ and Cmd+]
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "csv delimiter edge cases" in "~/dev/tally"
      When I open "csv delimiter edge cases" from the Rail
      And I press Cmd+[
      Then the open Session is "fix the importer"
      When I press Cmd+]
      Then the open Session is "csv delimiter edge cases"
