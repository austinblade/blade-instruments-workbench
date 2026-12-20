Feature: Open the Workbench
  To work on my Mac, I open the Workbench as an app, and my Sessions keep
  running on the Host whether or not the app is open.

  Not checked automatically:
    Signing, notarisation and the packaged app's first launch.
    Sessions on a replaced Host are lost until the Event Log is kept on disk
    (docs/plan.md, open questions).

  Rule: Desktop opens the Workbench on a running Host, or starts one

    @desktop
    Scenario: With no Host running, Desktop starts one and opens on it
      Given no Host is running
      When I open Desktop
      Then a Host is running
      And Desktop shows the Workbench from that Host

    @desktop
    Scenario: With a Host running, Desktop opens on it
      Given a Host is running with a Session in "~/dev/tally"
      When I open Desktop
      Then Desktop shows the Workbench from that Host
      And the Rail lists a Session under "tally"

  Rule: The Host keeps running when Desktop quits, and Desktop adopts it next time

    @desktop
    Scenario: Quitting mid-Run leaves the Run going
      Given Desktop is open on a Session in "~/dev/tally"
      And the Agent will reply "Done." when I let it
      And I prompt "Add a --json flag to tally export"
      When I quit Desktop
      And I let the Agent reply
      And I open Desktop
      Then the conversation shows "Done."

  Rule: Desktop adopts a Host only of its own version

    @desktop
    Scenario: A Host of another version is replaced
      Given a Host of another version is running with a Session in "~/dev/tally"
      When I open Desktop
      Then Desktop shows the Workbench from a Host of its own version
