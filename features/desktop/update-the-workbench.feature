Feature: Update the Workbench
  To stay current without being interrupted, Desktop fetches new versions
  quietly and installs one only when I restart it from Settings.

  Reviewed on the design board ("Desktop — install and update",
  "Updates — Settings → General" and "Restart to update — installing and
  failing").

  Not checked automatically:
    Fetching from GitHub Releases, signature checks, and an installed
    0.1.0 to 0.1.1 upgrade. Rehearsed by hand against a local feed.

  Rule: A new version downloads in the background and waits for me

    @web
    Scenario: A downloaded update is noted at the Rail's foot
      Given Desktop has downloaded version "0.1.1"
      When I open the Workbench
      Then the Rail's foot says "Update ready"
      And no dialog is open

    @web
    Scenario: The note opens Settings at General
      Given Desktop has downloaded version "0.1.1"
      When I choose "Update ready"
      Then Settings is open at "General"
      And General says "Workbench 0.1.1 is ready"

    @web
    Scenario: While downloading, General shows progress and no restart
      Given Desktop is downloading version "0.1.1"
      When I open Settings
      Then General says "Downloading 0.1.1 in the background."
      And General offers no "Restart to update"

  Rule: With automatic downloads off, nothing downloads until I check

    @web
    Scenario: Turning automatic downloads off is kept
      Given Desktop downloads updates automatically
      When I turn off "Download updates automatically"
      And I reopen the Workbench
      Then "Download updates automatically" is off

    @web
    Scenario: Checking finds and downloads a new version
      Given automatic downloads are off
      And version "0.1.1" is published
      When I choose "Check for updates"
      Then General says "Downloading 0.1.1 in the background."

    @web
    Scenario: Checking when current says so
      Given no newer version is published
      When I choose "Check for updates"
      Then General says "Up to date."

  Rule: Restart to update installs it, and my Sessions reopen

    @desktop
    Scenario: Restarting relaunches on the new version's Host
      Given Desktop has downloaded a new version
      And a Session in "~/dev/tally"
      When I choose "Restart to update"
      Then Desktop shows the Workbench from a Host of the new version
      And the Rail lists a Session under "tally"

    @web
    Scenario: Restarting shows the install under way
      Given Desktop has downloaded version "0.1.1"
      And I open Settings
      When I choose "Restart to update"
      Then General says "Installing Workbench 0.1.1"
      And General offers no "Restart to update"
      And the Rail's foot says "Installing…"

    @web
    Scenario: An install that fails says so plainly and can be tried again
      Given Desktop couldn't install version "0.1.1": "The command is disabled and cannot be executed"
      When I open Settings
      Then General says "Couldn’t install Workbench 0.1.1"
      And General doesn't show "The command is disabled" until I open "Details"
      And General offers "Try again"
      And the Rail's foot says "Update failed"

  Rule: I can't restart while an Agent is working or waiting on me

    @web
    Scenario: A working Session holds the restart
      Given Desktop has downloaded version "0.1.1"
      And the Agent is working in "Prepare the first public release"
      When I open Settings
      Then "Restart to update" is disabled
      And General says it can restart once "Prepare the first public release" finishes

    @web
    Scenario: The restart is offered once the Run settles
      Given Desktop has downloaded version "0.1.1"
      And the Agent is working in "Prepare the first public release"
      When the Run settles
      Then "Restart to update" is enabled

    @web
    Scenario: A Question waiting for me holds the restart
      Given Desktop has downloaded version "0.1.1"
      And the Agent asks me a Question in "fix the importer"
      When I open Settings
      Then "Restart to update" is disabled

  Rule: Settings opens at General

    @web
    Scenario: Cmd+, opens Settings at General
      Given a Session "fix the importer" in "~/dev/tally" is open
      When I press Cmd+,
      Then Settings is open at "General"

  Rule: In a browser, General shows the version and leaves updates to Desktop

    @web
    Scenario: Without Desktop, there is no updater
      Given the Workbench is open in a browser
      When I open Settings
      Then General says "Workbench 0.1.0"
      And General offers no "Check for updates"
