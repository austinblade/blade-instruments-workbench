Feature: Design on the board
  The Design Board Extension lets the Agent design screens as live HTML
  Artboards in the Canvas, which the person pans, zooms, presents, tweaks
  and comments on. Designs are documents of the Project, kept in its
  Design Folder, so every Session of the Project can open them.

  Rule: The Agent draws on the Session's Current Design with the "design" tool

    @host
    Scenario: The first create in a Session makes a Design named for its first Artboard
      Given a Session in "~/dev/tally" with the "design-board" Extension Enabled
      When the Session's Agent calls "design" to create an Artboard "Pricing" with html "<h1>Pricing</h1>"
      Then the Project has a Design named "Pricing" with one Artboard "Pricing"
      And it is the Session's Current Design
      And the Session emits a view opened event for "design-board"

    @host
    Scenario: The Agent reads, updates by find-and-replace, and removes an Artboard
      Given a Session whose Current Design has an Artboard "Home" with html "<h1>Hi</h1>"
      When the Session's Agent calls "design" to update "Home" replacing "Hi" with "Hello"
      Then reading "Home" returns "<h1>Hello</h1>"
      When the Session's Agent calls "design" to remove "Home"
      Then the Current Design has no Artboards

    @host
    Scenario: An edit whose text is not found exactly once is refused with a reason
      Given a Session whose Current Design has an Artboard "Home" with html "<p>a</p><p>a</p>"
      When the Session's Agent calls "design" to update "Home" replacing "a" with "b"
      Then the tool call fails saying the text occurs 2 times
      And the Artboard "Home" is unchanged

    @host
    Scenario: The Agent lists, opens, starts and duplicates Designs of the Project
      Given the Project "~/dev/tally" has Designs "Pricing" and "Onboarding"
      When the Session's Agent calls "design" to list Designs
      Then it sees "Pricing" and "Onboarding"
      When the Session's Agent calls "design" to open "Onboarding"
      Then "Onboarding" is the Session's Current Design
      When the Session's Agent calls "design" to duplicate it as "Onboarding v2" and open the copy
      Then the Project has a Design "Onboarding v2" with the same Artboards
      And "Onboarding v2" is the Session's Current Design

  Rule: Designs live in the Project's Design Folder, ".agents/designs" unless the Project chooses another

    @host
    Scenario: A Design is saved under .agents/designs by default
      Given a Session in "~/dev/tally" with the "design-board" Extension Enabled
      When the Session's Agent creates a Design "Pricing"
      Then "~/dev/tally/.agents/designs" holds that Design's file
      And nothing about the Design's history is written inside the Project

    @host
    Scenario: A Project can choose another Design Folder inside it
      Given the Project "~/dev/tally" has chosen "design/mocks" as its Design Folder
      When a Session in "~/dev/tally" creates a Design "Pricing"
      Then "~/dev/tally/design/mocks" holds that Design's file

    @host
    Scenario: A Design Folder outside the Project is refused
      When the Project "~/dev/tally" chooses "../elsewhere" as its Design Folder
      Then the choice is refused

    @web
    Scenario: Choosing the Design Folder in Settings
      Given the Settings for "~/dev/tally" with the "design-board" Extension Enabled
      Then the Design Folder shows ".agents/designs"
      When I choose "design/mocks" as the Design Folder
      Then the Design Folder shows "design/mocks"
      When I reset the Design Folder
      Then the Design Folder shows ".agents/designs" again

  Rule: The board shows each Artboard sandboxed, live as the Design changes

    @web
    Scenario: The Agent's create opens the Design Tab with its Artboards
      Given a Session in "~/dev/tally" with the "design-board" Extension Enabled
      When the Agent creates Artboards "Option A" and "Option B"
      Then the Canvas is open on the "Design" Tab
      And the board shows Artboards "Option A" and "Option B" in sandboxed frames

    @web
    Scenario: A change to the Design updates the open board
      Given the board is showing an Artboard "Home"
      When the Agent updates "Home"
      Then the board shows the new html of "Home" without reloading the others

    @web
    Scenario: Moving an Artboard on the board is saved to the Design
      Given the board is showing an Artboard "Home"
      When I drag "Home" to a new place
      Then the Design keeps "Home" at that place

    @web
    Scenario: Presenting steps through the Artboards full window
      Given the board is showing Artboards "Option A" and "Option B"
      When I present the Design
      Then "Option A" fills the window
      When I press the right arrow
      Then "Option B" fills the window
      When I press Escape
      Then the board is showing again

    @web
    Scenario: The selected Artboard switches viewport from the toolbar
      Given the board is showing an Artboard "Home" at 1440 by 900
      When I select "Home" and choose the "Phone" viewport
      Then the Design keeps "Home" at 390 by 844

    @web
    Scenario: An Artboard's label shows its page errors and open Design Comments
      Given the board is showing an Artboard "Home" whose page throws "boom"
      And "Home" has one open Design Comment
      Then the label of "Home" shows 1 error and 1 open Design Comment

    @web
    Scenario: Removing an Artboard from the board asks first and takes its Design Comments
      Given the board is showing an Artboard "Home" with a Design Comment
      When I remove "Home" and confirm
      Then the Design has no Artboard "Home" and no Design Comments

    @web
    Scenario: Without a Current Design the board is the Project's library
      Given the Project "~/dev/tally" has Designs "Pricing" and "Onboarding"
      And a Session in "~/dev/tally" with no Current Design
      When I open the "Design" Tab
      Then I see "Pricing" and "Onboarding" in the library
      When I open "Pricing"
      Then "Pricing" is the Session's Current Design

    @web
    Scenario: The Design's name menu renames, duplicates, and moves to another Design
      Given the board is showing the Design "Pricing"
      When I rename it "Pricing page" from its name menu
      Then the Design is named "Pricing page"
      When I choose "Open another" and "Onboarding"
      Then "Onboarding" is the Session's Current Design

  Rule: Every change is a step that can be undone, redone, or restored from the Design History

    @host
    Scenario: One Agent turn is one step
      Given a Session whose Current Design has an Artboard "Home"
      When the Agent adds "About" and updates "Home" in one turn
      Then undoing once removes "About" and restores "Home"
      And redoing brings both back

    @web
    Scenario: Undo and redo from the board
      Given the board is showing an Artboard "Home"
      When I drag "Home" to a new place
      And I press "⌘Z"
      Then "Home" is back where it was
      When I press "⌘⇧Z"
      Then "Home" is at the new place again

    @web
    Scenario: Looking at a past state and restoring it
      Given a Design with the steps "Add Home", "Add About" and "Remove Home"
      When I open the Design History and choose "Add About"
      Then the board shows "Home" and "About" and cannot be changed
      When I restore it
      Then the Design has "Home" and "About"

    @host
    Scenario: The Design History is kept in the State Dir, not the Project
      Given a Session in "~/dev/tally" whose Agent has changed a Design
      Then the Design History is under the Host's State Dir
      And the Project's Design Folder holds only the Design's file

  Rule: Tweaks reach the page as CSS variables, window.designTweaks and a "tweaks" event

    @web
    Scenario: Changing a Tweak updates the page without a turn and is saved
      Given the board is showing an Artboard with a "color" Tweak "accent" defaulting to "#c8f560"
      When I set "accent" to "#AD4137"
      Then the page's "--tweak-accent" is "#AD4137"
      And the page received a "tweaks" event with accent "#AD4137"
      And the Design keeps "accent" as "#AD4137"

    @host
    Scenario: A Tweak the page cannot use is refused
      When the Session's Agent creates an Artboard with a "choice" Tweak with one option
      Then the tool call fails saying a choice needs two options

  Rule: Text edited in place on the board changes the html, or asks the Agent when it can't

    @web
    Scenario: Text that appears once in the html is replaced directly
      Given the board is showing an Artboard "Home" with a heading "Hello"
      When I edit the heading's text to "Hello there" with the Edit text tool
      Then the html of "Home" has "Hello there"
      And the Session receives no Prompt

    @web
    Scenario: Text the board can't find once goes to the Agent
      Given the board is showing an Artboard "Home" whose heading is written by its script
      When I edit the heading's text to "Hi" with the Edit text tool
      Then the Session receives a follow-up Prompt asking to change the heading to "Hi"

  Rule: A Design Comment pinned on the board can reach the Agent, which replies and resolves it

    @web
    Scenario: Posting a Design Comment sends it to the Agent as a follow-up
      Given the board is showing an Artboard "Home" with a heading "Hello"
      When I pin a Design Comment "Shorter headline" on the heading with Send to Agent on
      Then the Design keeps the Design Comment on "Home"
      And the Session receives a follow-up Prompt naming "Home", the heading and "Shorter headline"

    @web
    Scenario: A Design Comment with Send to Agent off stays on the board
      Given the board is showing an Artboard "Home"
      When I pin a Design Comment "Just a note" with Send to Agent off
      Then the Design keeps the Design Comment on "Home"
      And the Session receives no Prompt

    @host
    Scenario: The Agent replies to a Design Comment and resolves it
      Given the Current Design has an open Design Comment "Shorter headline" on "Home"
      When the Session's Agent calls "design" to list Design Comments
      Then it sees "Shorter headline" with its id
      When the Session's Agent replies "Done" to it and resolves it
      Then the Design Comment's thread ends with the Agent's "Done"
      And the Design Comment is resolved
