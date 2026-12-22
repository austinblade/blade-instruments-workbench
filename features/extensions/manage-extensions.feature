Feature: Manage Extensions
  Extensions add optional Views and Agent Tools behind a message-only API,
  and are Enabled per Project.

  Rule: Each Project chooses which Extensions are Enabled, and new Sessions get their Agent Tools

    @host
    Scenario: A Project's default Extensions are Enabled and their Agent Tools reach new Sessions
      Given a Host with the "viewer" Extension registered and on by default
      When a Client lists Extensions for "~/dev/tally"
      Then "viewer" is Enabled for "~/dev/tally"
      And opening a Session in "~/dev/tally" gives its Agent the "open_viewer" tool

    @host
    Scenario: Disabling an Extension for a Project takes effect on Sessions opened afterwards
      Given a Host with the "viewer" Extension registered and on by default
      And a Session is open in "~/dev/tally"
      When a Client disables "viewer" for "~/dev/tally"
      And a second Session opens in "~/dev/tally"
      Then the first Session still has the "open_viewer" tool
      And the second Session does not have the "open_viewer" tool

    @host
    Scenario: Enabled Extensions persist across Host restarts
      Given a Host with the "viewer" Extension registered and on by default
      And a Client disables "viewer" for "~/dev/tally"
      When the Host restarts
      And a Client lists Extensions for "~/dev/tally"
      Then "viewer" is disabled for "~/dev/tally"

  Rule: Settings lets me enable or disable Extensions per Project

    @web
    Scenario: Toggling an Extension in Settings updates its Project and notes that it applies to new Sessions
      Given a Session in "~/dev/tally" with the "viewer" Extension Enabled
      When I open Settings to "Extensions"
      Then I see the "Viewer" Extension enabled for "~/dev/tally"
      When I toggle the "Viewer" Extension off
      Then the "Viewer" Extension is disabled for "~/dev/tally"
      And Settings notes that changes apply to new Sessions
