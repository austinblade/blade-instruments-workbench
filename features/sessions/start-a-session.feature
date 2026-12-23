Feature: Start a Session
  To begin work, I write my Prompt in the front door, choose the Project,
  Model and Thinking Level underneath, and send. Nothing starts on the
  Host until I send, so the Rail never fills with empty Sessions.

  Not checked automatically:
    How the front door, tray, Project menu and folder browser look.
    Reviewed on the design board ("New Session — Option C: Copilot's tray").

  Rule: The front door starts a Session with its first Prompt

    @web
    Scenario: Sending a Prompt opens the Session and prompts it
      Given a Session "fix the importer" in "~/dev/tally"
      When I open the Workbench
      And I type "Add a --json flag to tally export" in the front door
      And I start the Session
      Then the Host opens a Session in "~/dev/tally" with "Add a --json flag to tally export"
      And the Workbench opens that Session

    @host
    Scenario: Opening a Session with a Prompt starts and prompts it in one go
      Given a Project "~/dev/tally"
      When I open a Session in "~/dev/tally" with the Prompt "Add a --json flag"
      Then the Host lists a Session named "Add a --json flag" under "~/dev/tally"

    @web
    Scenario: If the Host refuses to open, my Prompt stays in the front door
      Given a Session "fix the importer" in "~/dev/tally"
      And the Host will refuse to open "~/dev/tally" with "There is no folder at ~/dev/tally"
      When I open the Workbench
      And I type "Add a --json flag" in the front door
      And I start the Session
      Then the front door still reads "Add a --json flag"
      And the front door shows "There is no folder at ~/dev/tally"

  Rule: The front door chooses the Project I was working in, or the most recent

    @web
    Scenario: Opening the Workbench starts on the most recent Project
      Given a Session "tidy notes" in "~/dev/dotfiles" active at 1000
      And a Session "fix the importer" in "~/dev/tally" active at 2000
      When I open the Workbench
      Then the front door's Project is "tally"

    @web
    Scenario: Starting a new Session from an open Session keeps its Project
      Given a Session "tidy notes" in "~/dev/dotfiles" active at 1000
      And a Session "fix the importer" in "~/dev/tally" active at 2000
      When I open the Session "tidy notes"
      And I click New Session in the Rail
      Then the front door's Project is "dotfiles"

    @web
    Scenario: Starting a new Session from a Project's menu uses that Project
      Given a Session "tidy notes" in "~/dev/dotfiles" active at 1000
      And a Session "fix the importer" in "~/dev/tally" active at 2000
      When I open the Workbench
      And I start a new Session in "dotfiles" from the Rail
      Then the front door's Project is "dotfiles"

    @web
    Scenario: On first run, Start waits for a Project
      Given no Sessions
      When I open the Workbench
      And I type "Add a --json flag" in the front door
      Then the front door asks to choose a Project
      And Start is disabled

  Rule: The front door's Composer knows the chosen Project before a Session starts

    @web
    Scenario: @ lists the chosen Project's files, and follows when I switch Projects
      Given a Session "tidy notes" in "~/dev/dotfiles" with the file "zshrc"
      And a Session "fix the importer" in "~/dev/tally" with the file "src/export.ts"
      When I open the Workbench
      And I type "@ex" in the front door
      Then the files list offers "src/export.ts"
      When I choose the recent Project "dotfiles"
      And I replace the front door text with "@zsh"
      Then the files list offers "zshrc"

    @web
    Scenario: / lists the chosen Project's Skills before a Session starts
      Given a Session "fix the importer" in "~/dev/tally" with the skill "tdd"
      When I open the Workbench
      And I type "/" in the front door
      Then the Skills list offers "tdd"

    @web
    Scenario: The tray shows the chosen Project's branch when it is a git repository
      Given a Session "tidy notes" in "~/dev/dotfiles" with no branch
      And a Session "fix the importer" in "~/dev/tally" on branch "main"
      When I open the Workbench
      Then the front door shows the branch "main"
      When I choose the recent Project "dotfiles"
      Then the front door shows no branch

    @host
    Scenario: The Host reads a git repository's branch, and null for a plain folder
      Given a git repository "~/dev/tally" on branch "feature/export"
      And a plain folder "~/dev/scratch"
      Then the Host reports the branch of "~/dev/tally" as "feature/export"
      And the Host reports no branch for "~/dev/scratch"

  Rule: The Project menu lists recent Projects and narrows them as I type

    @web
    Scenario: Recent Projects are newest first, and typing narrows them without taking a path
      Given a Session "tidy notes" in "~/dev/dotfiles" active at 1000
      And a Session "fix the importer" in "~/dev/tally" active at 2000
      When I open the Workbench
      And I open the Project menu
      Then the Project menu lists "tally" then "dotfiles"
      When I search Projects for "~/dev/other"
      Then the Project menu offers no Projects

  Rule: Add a Project browses the Host's folders

    @host
    Scenario: Listing folders starts at home, hides dotfiles and goes up to the root
      Given the Host's home has folders "dev", "Documents" and ".ssh", and a file "notes.txt"
      When I list folders with no path
      Then the listed folders are "dev" and "Documents"
      And the parent folder is above home

    @web
    Scenario: Browsing into a folder, filtering and choosing it
      Given the Host's home has folders "dev" and "Documents"
      And "~/dev" has folders "blade-instruments" and "tally"
      When I open the Workbench
      And I open Add a Project
      And I enter the folder "dev"
      And I filter folders for "tal"
      Then the folder browser lists only "tally"
      When I enter the folder "tally"
      And I use this folder
      Then the front door's Project is "tally"

    @web
    Scenario: An empty folder can still be used
      Given the Host's home has an empty folder "new-thing"
      When I open the Workbench
      And I open Add a Project
      And I enter the folder "new-thing"
      Then the folder browser says "No folders in here."
      When I use this folder
      Then the front door's Project is "new-thing"

    @web
    Scenario: An unreadable folder says why and disables Use this folder
      Given the Host's home has an unreadable folder "Private" with "Can't open ~/Private: permission denied"
      When I open the Workbench
      And I open Add a Project
      And I enter the folder "Private"
      Then the folder browser says "Can't open ~/Private: permission denied"
      And Use this folder is disabled
      When I go up a folder
      Then the folder browser lists "Private"
