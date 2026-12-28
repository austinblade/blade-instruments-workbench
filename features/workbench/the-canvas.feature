Feature: The Canvas
  A person wants to inspect Views beside a Document in tabbed panels, search
  and open new Tabs from the strip, maximize the Canvas for reading, and have
  each Document remember its own Tabs.

  Not checked automatically:
    How far the Canvas drags: well past half the window, until the Document
    is at its narrowest; dragging on narrows the Rail, then hides it.

  Rule: The Canvas stays out of the way until a Document offers Views

    @web
    Scenario: When a Document offers no Views, the Canvas and its toggle are hidden
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers no Canvas Views
      Then the Canvas is hidden
      And the Canvas toggle is not shown

    @web
    Scenario: Showing and hiding the Canvas with Opt+Cmd+B and the toggle button
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal", "Changes", and "Files"
      When I press Opt+Cmd+B
      Then the Canvas is shown
      When I click the Canvas toggle button
      Then the Canvas is hidden

    @web
    Scenario: Toggling the Canvas from the Search palette
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal" and "Changes"
      When I press Cmd+K
      And I type "canvas" in the Search palette
      And I press Enter in the Search palette
      Then the Canvas is shown

  Rule: Tabs are opened, searched, switched, and closed in the Canvas

    @web
    Scenario: Opening a View from the tab picker adds it as the active Tab
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal", "Changes", and "Files"
      And the Canvas is open
      When I open the Canvas tab picker
      And I choose "Changes" in the Canvas tab picker
      Then the Canvas has active Tab "Changes"
      And the Canvas shows the "Changes" View

    @web
    Scenario: Searching in the tab picker filters offered Views and open Tabs
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal", "Changes", and "Files"
      And the Canvas is open with Tab "Terminal"
      When I open the Canvas tab picker
      And I type "fi" in the Canvas tab picker
      Then the Canvas tab picker lists "Files"
      And the Canvas tab picker does not list "Terminal"

    @web
    Scenario: Switching between open Tabs shows each View's body
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal" and "Changes"
      And the Canvas is open with Tabs "Terminal" and "Changes"
      When I select the Canvas Tab "Terminal"
      Then the Canvas has active Tab "Terminal"
      And the Canvas shows the "Terminal" View

    @web
    Scenario: Closing the active Tab activates a neighbour, and closing the last shows the empty state
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal" and "Changes"
      And the Canvas is open with Tabs "Terminal" and "Changes"
      When I close the Canvas Tab "Changes"
      Then the Canvas has active Tab "Terminal"
      When I close the Canvas Tab "Terminal"
      Then the Canvas shows the empty state
      When I open a Tab from the Canvas empty state
      Then the Canvas tab picker is open

    @web
    Scenario: When Tabs don't fit, those beside the active one still show in part
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal output", "Changes to review", and "Files in this Project"
      And the Canvas is open with Tab "Terminal output"
      And the Canvas is open with Tabs "Changes to review" and "Files in this Project"
      When I select the Canvas Tab "Changes to review"
      Then the Canvas shows the whole of the Tab "Changes to review"
      And the Canvas shows part of the Tabs "Terminal output" and "Files in this Project"

    @web
    Scenario: Tabs that don't fit have a scroll bar to drag
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal output", "Changes to review", and "Files in this Project"
      And the Canvas is open with Tab "Terminal output"
      Then the Canvas Tabs have no scroll bar
      When the Canvas is open with Tabs "Changes to review" and "Files in this Project"
      Then the Canvas Tabs' scroll bar is at the end
      When I drag the Canvas Tabs' scroll bar to the start
      Then the Canvas shows the whole of the Tab "Terminal output"
  Rule: Each Document remembers its own Canvas Tabs and open state

    @web
    Scenario: Switching Sessions keeps each Session's own Tabs and active Tab
      Given a Session "fix the importer" in "~/dev/tally" is open
      And a Session "add --json flag" in "~/dev/tally"
      And the Document offers Canvas Views "Terminal" and "Changes"
      And the Canvas is open with Tab "Changes"
      When I open "add --json flag" from the Rail
      And I press Opt+Cmd+B
      And I open the Canvas tab picker
      And I choose "Terminal" in the Canvas tab picker
      Then the Canvas has active Tab "Terminal"
      When I open "fix the importer" from the Rail
      Then the Canvas has active Tab "Changes"

    @web
    Scenario: Reloading the Workbench restores a Document's Canvas Tabs and open state
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal" and "Changes"
      And the Canvas is open with Tabs "Terminal" and "Changes"
      When the Workbench reloads
      Then the Canvas is shown
      And the Canvas has active Tab "Changes"

  Rule: The Canvas can be maximized and restored

    @web
    Scenario: Maximizing the Canvas hides the Document, and Escape restores it
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal" and "Changes"
      And the Canvas is open with Tab "Changes"
      When I maximize the Canvas
      Then the Canvas is maximized
      When I press Escape
      Then the Canvas is not maximized

    @web
    Scenario: Hiding a maximized Canvas restores the Document
      Given a Session "fix the importer" in "~/dev/tally" is open
      And the Document offers Canvas Views "Terminal" and "Changes"
      And the Canvas is open with Tab "Changes"
      When I maximize the Canvas
      And I press Opt+Cmd+B
      Then the Canvas is hidden
      And the Canvas is not maximized
