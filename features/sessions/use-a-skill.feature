Feature: Use a skill
  A skill is a way of working the Agent can follow, written down as a folder
  with a SKILL.md in it. A / at the start of a Prompt asks the Agent to
  follow one. The Host keeps its own skills in its State Dir, and a Project
  can bring its own in .agents/skills. Skills anywhere else on my machine
  aren't offered, so a Session only follows what I put there for it.

  Not checked automatically:
    How the Skills list looks, and Show in Finder opening the folder.
    Reviewed on the design board ("A richer Composer", "Skills in Settings").

  Rule: / at the start of a Prompt lists this Session's skills

    @web
    Scenario: Typing / lists the skills, with where each comes from
      Given the Host has the skill "tdd"
      And "tally" has the skill "release"
      And a Session in "tally"
      When I type "/" in the Composer
      Then the Skills list shows "tdd" from "Workbench" and "release" from "tally"
      And each shows its description

    @web
    Scenario: Typing after / narrows the list
      Given the Host has the skills "tdd", "code-review" and "grilling"
      And a Session
      When I type "/gr" in the Composer
      Then the Skills list shows "grilling"

    @web
    Scenario: Choosing a skill writes its name
      Given the Host has the skill "tdd"
      And a Session
      When I type "/t" in the Composer
      And I press "Enter"
      Then the Composer reads "/tdd "
      And the Skills list is closed

    @web
    Scenario: Escape closes the list and keeps what I typed
      Given the Host has the skill "tdd"
      And a Session
      When I type "/t" in the Composer
      And I press "Escape"
      Then the Skills list is closed
      And the Composer reads "/t"

    @web
    Scenario: A / later in a Prompt is just text
      Given the Host has the skill "tdd"
      And a Session
      When I type "Look in src/" in the Composer
      Then the Skills list is closed

    @web
    Scenario: The + menu can start a skill
      Given the Host has the skill "tdd"
      And a Session
      When I choose "A skill" from the Composer's + menu
      Then the Composer reads "/"
      And the Skills list is open

    @web
    Scenario: With no skills, the list says where to add one
      Given the Host has no skills
      And a Session
      When I type "/" in the Composer
      Then the Skills list says "No skills yet. Add one in Settings"
      When I choose "Add one in Settings"
      Then Settings is open at "Skills"

  Rule: The / list offers /compact among the skills, from the Workbench
    /compact isn't a skill but a Workbench Command (See the context). It
    can't be chosen while there is nothing it could compact.

    @web
    Scenario: Typing / offers /compact with the skills
      Given the Host has the skill "tdd"
      And a Session
      When I type "/" in the Composer
      Then the Skills list shows "compact" from "Workbench" and "tdd" from "Workbench"

    @web
    Scenario: /compact is unavailable before the Session has a context
      Given the Host has the skill "tdd"
      And a Session
      When I type "/co" in the Composer
      Then "compact" is unavailable in the Skills list

    @web
    Scenario: /compact is unavailable while the Agent is compacting
      Given the Agent is compacting
      When I type "/co" in the Composer
      Then "compact" is unavailable in the Skills list

  Rule: A skill named compact isn't offered, and Settings says why

    @host
    Scenario: The Workbench's /compact wins over a skill of that name
      Given the Host has the skill "compact"
      When I start a Session
      Then the Session doesn't offer "compact"

    @web
    Scenario: Settings says why a skill named compact isn't offered
      Given the Host has the skill "compact"
      When I open Settings at "Skills"
      Then "compact" says "Not offered: the Workbench's /compact has its name."

  Rule: A Prompt that starts with a skill asks the Agent to follow it

    @host
    Scenario: The Agent follows the skill I named
      Given the Host has the skill "tdd"
      And a Session
      When I prompt "/tdd add a --json flag to export"
      Then the Agent follows the skill "tdd" for "add a --json flag to export"

    @host
    Scenario: A / that names no skill is sent as I wrote it
      Given the Host has the skill "tdd"
      And a Session
      When I prompt "/usr/bin has no git"
      Then the Agent receives "/usr/bin has no git"

    @web
    Scenario: The Transcript shows the skill a Prompt named
      Given the Host has the skill "tdd"
      And a Session
      When I prompt "/tdd add a --json flag to export"
      Then my Prompt reads "/tdd add a --json flag to export"
      And "/tdd" stands out as a skill

  Rule: A Session's skills are the Host's and its Project's, and no one else's

    @host
    Scenario: Every Session gets the Host's skills
      Given the Host has the skill "tdd"
      When I start a Session in "tally"
      Then the Session offers "tdd", from the Workbench

    @host
    Scenario: A Project's skills are offered only in its Sessions
      Given "tally" has the skill "release"
      When I start a Session in "tally"
      And I start a Session in "ledger"
      Then the Session in "tally" offers "release", from "tally"
      And the Session in "ledger" doesn't offer "release"

    @host
    Scenario: My own skills elsewhere aren't offered
      Given I have the skill "mine" in my home folder's .agents/skills
      When I start a Session
      Then the Session doesn't offer "mine"

    @host
    Scenario: A Project's skill wins over the Host's of the same name
      Given the Host has the skill "release"
      And "tally" has the skill "release"
      When I start a Session in "tally"
      Then the Session offers "release" once, from "tally"

    @host
    Scenario: A skill added later is offered to the next Session
      Given a Session
      When I add the skill "grilling" to the Host
      Then the Session doesn't offer "grilling"
      When I start a Session
      Then the new Session offers "grilling"

  Rule: Settings shows the Host's skills and where they live

    @web
    Scenario: Settings lists the Host's skills
      Given the Host has the skills "tdd", "code-review" and "grilling"
      When I open Settings at "Skills"
      Then I see "code-review", "grilling" and "tdd", each with its description

    @web
    Scenario: Settings shows the skills folder
      Given the Host has no skills
      When I open Settings at "Skills"
      Then I see the Host's skills folder
      And it says "No skills yet. Put a folder with a SKILL.md here, and the next Session can use it."
      When I choose "Copy"
      Then the skills folder is copied

    @web
    Scenario: A skill that isn't offered says why
      Given the Host has the skill "ship-it", whose SKILL.md has no description
      When I open Settings at "Skills"
      Then "ship-it" says "Not offered: its SKILL.md has no description."

    @host
    Scenario: A skill without a description isn't offered
      Given the Host has the skill "ship-it", whose SKILL.md has no description
      When I start a Session
      Then the Session doesn't offer "ship-it"

    @desktop
    Scenario: Desktop can show the skills folder
      Given the Workbench in Desktop
      When I open Settings at "Skills"
      And I choose "Show in Finder"
      Then the Host's skills folder is shown in the Finder

    @web
    Scenario: A browser can't show the folder
      When I open Settings at "Skills" in a browser
      Then there is no "Show in Finder"
