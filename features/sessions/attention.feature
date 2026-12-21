Feature: Know when a Session needs me
  I start a Session and go do something else. The Workbench tells me when
  an Agent asks me something or finishes, and the Rail shows what I have
  not read yet, so I come back at the right moment and nothing slips by.

  Not checked automatically:
    How the unread mark and the notification look, and the Dock's badge
    on a signed app. Reviewed on the design board ("Attention").

  Rule: A Run that finishes while I'm not looking leaves its Session unread

    @web
    Scenario: A Session that finished in the background is unread
      Given a Session "fix the importer" in "~/dev/tally" whose Agent is working
      And I have another Session open
      When its Run finishes
      Then the Rail shows "fix the importer" as unread

    @web
    Scenario: A Session I am watching when it finishes stays read
      Given a Session "fix the importer" in "~/dev/tally" whose Agent is working
      And I have it open
      When its Run finishes
      Then the Rail shows "fix the importer" as read

    @web
    Scenario: A Run I stopped leaves nothing unread
      Given a Session "fix the importer" in "~/dev/tally" whose Agent is working
      And I have another Session open
      When I stop it from the Rail
      Then the Rail shows "fix the importer" as read

  Rule: Opening an unread Session reads it, for every Client and for good

    @web
    Scenario: Opening an unread Session reads it
      Given an unread Session "fix the importer" in "~/dev/tally"
      When I open it from the Rail
      Then the Rail shows "fix the importer" as read

    @web
    Scenario: A Session read in one window is read in the others
      Given an unread Session "fix the importer" in "~/dev/tally"
      And the Workbench open in two windows
      When I open it from the Rail in one
      Then the other's Rail shows "fix the importer" as read

    @host
    Scenario: Unread is kept across a Host restart
      Given a Session whose Run finished while no Client watched it
      When the Host restarts
      Then the Session is listed as unread

  Rule: A folded Project shows that it holds something for me

    @web
    Scenario: A folded Project with an unread Session shows it
      Given an unread Session "fix the importer" in "~/dev/tally"
      And I have a Session in another Project open
      When I open the Workbench
      Then the Rail shows "tally" folded, holding something unread

  Rule: Desktop notifies me when a Session asks or finishes, unless I'm looking

    @desktop
    Scenario: A Question notifies me while Desktop is in the background
      Given Desktop is open, and not in front
      When a Session "migrate the fixtures" asks "Run rm -rf dist?"
      Then Desktop notifies "migrate the fixtures" with "Asks: Run rm -rf dist?"

    @desktop
    Scenario: A finished Run notifies me while Desktop is in the background
      Given Desktop is open, and not in front
      When a Session "fix the importer" finishes its Run
      Then Desktop notifies "fix the importer" with "Finished"

    @desktop
    Scenario: Nothing is notified while Desktop is in front
      Given Desktop is open, and in front
      When a Session "fix the importer" finishes its Run
      Then Desktop notifies nothing

    @desktop
    Scenario: Clicking a notification opens its Session
      Given Desktop notified that "fix the importer" finished
      When I click the notification
      Then Desktop is in front, showing "fix the importer"

  Rule: The Dock counts the Sessions waiting on me

    @desktop
    Scenario: The Dock counts Sessions blocked on a Question
      Given Desktop is open
      When 2 Sessions each ask a Question
      Then the Dock's badge reads "2"

    @desktop
    Scenario: The badge clears when nothing is waiting
      Given Desktop's badge reads "1"
      When I answer that Session's Question
      Then the Dock has no badge
