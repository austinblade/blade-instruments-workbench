Feature: Use the browser
  The Browser Extension puts a web page beside a Session. I use it, and so
  does the Agent: it opens pages, reads them, clicks and types, to check
  what it built or do something for me on the web.

  Not checked automatically:
    How the Browser looks. Reviewed on the design board ("Browser").

  Rule: Each Session has one page of its own, and I can use it myself

    @desktop
    Scenario: I open an address
      Given a Session with the Browser open
      When I enter the address of a page titled "New entry"
      Then the Browser shows "New entry"

    @desktop
    Scenario: Each Session keeps its own page
      Given a Session "Forms" whose page is "New entry"
      And a Session "Lists" whose page is "All entries"
      When I open the Session "Forms"
      Then the Browser shows "New entry"

    @desktop
    Scenario: A Session's page comes back after Desktop restarts
      Given a Session whose page is "New entry"
      When I quit Desktop and open it again on that Session
      Then the Browser shows "New entry"

  Rule: The Agent opens and reads the page, even when its Session isn't on screen

    @desktop
    Scenario: The Agent opens a page and reads it
      Given a Session with the Browser open
      When its Agent navigates to "New entry" and reads the page
      Then the Agent gets its title, address, text and console errors
      And the Agent gets a numbered list with the button "Add entry"

    @desktop
    Scenario: The Agent works in a Session I'm not looking at
      Given a Session whose page is "New entry"
      And I am looking at another Session
      When its Agent types "Coffee" into "Name" and clicks "Add entry"
      Then the page has the entry "Coffee"
      And I am still looking at the other Session

    @host
    Scenario: A Model that sees images gets a picture of the page
      Given a Session on a Model that sees images, with a page open
      When its Agent reads the page
      Then the Agent gets a screenshot

    @host
    Scenario: Without Desktop, the Agent is told why it can't browse
      Given a Session whose Host has no Desktop attached
      When its Agent navigates to "http://localhost:5173/"
      Then the tool call fails saying the Browser needs Desktop

  Rule: The Agent acts on a control it has read, or fails and says why

    @desktop
    Scenario: An action returns the page as it is afterwards
      Given a Session whose Agent has read the page "New entry"
      When the Agent clicks "Add entry"
      Then the Agent gets the page with "Entry added"

    @desktop
    Scenario: A control that has gone isn't clicked
      Given a Session whose Agent has read the page "New entry"
      And "Add entry" is replaced by "Delete all" in the same place
      When the Agent clicks "Add entry"
      Then the tool call fails saying to read the page again
      And "Delete all" was not clicked

    @desktop
    Scenario: A control behind a dialog isn't clicked
      Given a Session whose Agent has read the page "New entry"
      And a dialog covers "Add entry"
      When the Agent clicks "Add entry"
      Then the tool call fails saying something covers it

    @desktop
    Scenario: A control in a frame is used like any other
      Given a Session whose Agent has read the page "Framed"
      When the Agent clicks "Add entry"
      Then the Agent gets the page with "Entry added"

    @desktop
    Scenario: A dialog the Agent sets off is dismissed, and never opens in front of me
      Given a Session whose Agent has read the page "New entry"
      And "Add entry" asks "Sure?" first
      When the Agent clicks "Add entry"
      Then the Agent gets the page with "It opened a dialog, dismissed: Sure?"
      And no dialog opened in front of me

  Rule: The Agent acts freely on localhost, and asks once per Session before acting on any other site

    @host
    Scenario: Acting on localhost doesn't ask
      Given a Session whose page is "http://localhost:5173/new"
      When its Agent clicks "Add entry"
      Then the click is sent and no Question is asked

    @host
    Scenario: The first action on a site asks, and the next doesn't
      Given a Session whose page is "https://example.com/issues"
      When its Agent clicks "Comment"
      Then the Session asks "Let the Agent act on example.com?"
      When I answer "Allow for this Session"
      Then the click is sent
      And another click on that site doesn't ask

    @host
    Scenario: Not allowing it sends nothing
      Given a Session whose Agent asks to act on "example.com"
      When I answer "Don't allow"
      Then no click is sent
      And the tool call fails saying I didn't allow it

    @host
    Scenario: Dismissing the Question sends nothing
      Given a Session whose Agent asks to act on "example.com"
      When I dismiss the Question
      Then no click is sent
      And the tool call fails saying I didn't allow it

    @host
    Scenario: A redirect to another site asks again
      Given a Session allowed to act on "example.com"
      When its page redirects to "other.example.org" and its Agent clicks "Pay"
      Then the Session asks "Let the Agent act on other.example.org?"

  Rule: A page can't reach the Workbench, the Host or my files

    @desktop
    Scenario: A file doesn't open
      Given a Session whose page is "New entry"
      When its Agent navigates to "file:///etc/hosts"
      Then the tool call fails and the page stays as it was

    @desktop
    Scenario: The Host doesn't open
      Given a Session whose page is "New entry"
      When its Agent navigates to the Host's own address
      Then the tool call fails and the page stays as it was

    @desktop
    Scenario: A page gets nothing of Desktop's
      Given a Session whose page asks for the Desktop Bridge and my location
      Then the page gets neither

  Rule: I see what the Agent does, and can stop it

    @web
    Scenario: The Browser says what the Agent is doing
      Given a Session with the Browser open
      When its Agent clicks "Add entry"
      Then the Browser says "Clicking “Add entry”"

    @host
    Scenario: Stopping the Run stops the action
      Given a Session whose Agent is waiting for text on its page
      When I stop the Run
      Then Desktop is told to stop waiting
      And nothing more is sent to the page

  Rule: An element I pick goes into the Composer

    @desktop
    Scenario: Pick a button
      Given a Session whose page is "New entry"
      When I pick "Add entry" on the page
      Then the Composer has the button's HTML and a picture of it attached

  Rule: Without Desktop, the Browser isn't offered

    @web
    Scenario: The Workbench in a plain browser
      Given the Workbench is open in a browser
      When I open a Session in "~/dev/tally" with the "browser" Extension Enabled
      Then the Canvas does not offer a "Browser" View
