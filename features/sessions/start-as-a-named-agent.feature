Feature: Start as a Named Agent
  I want to start a Session as one of my Named Agents (a reviewer, a
  designer) and work with it directly, so an Agent I wrote down for a job
  brings its instructions, Model and tools without me repeating them. The
  Host keeps its own Agents in its State Dir, and a Project can bring its
  own in .agents/agents. The same Agents are what a Session's Agent
  delegates to (delegate-to-subagents.feature).

  Not checked automatically:
    How the Agent picker and the Agents list look, and Show in Finder
    opening the folder. Reviewed on the design board ("New Session — start
    as a Named Agent", "Settings — Agents").

  Rule: The New Session tray offers the Agents I can start a Session as

    @web
    Scenario: The Agent picker lists the Default Agent, then the Project's and the Host's
      Given the Host has the Agent "reviewer", offered to start
      And "tally" has the Agent "designer", offered to start
      When I start a new Session in "tally"
      Then the Agent picker offers "Default Agent", "designer" from "tally" and "reviewer" from the Workbench
      And each Agent shows its description

    @web
    Scenario: An Agent offered only to delegate to isn't in the picker
      Given the Host has the Agent "scout", offered to delegate to
      When I start a new Session
      Then the Agent picker doesn't offer "scout"

    @web
    Scenario: A new Session starts as the Default Agent
      Given the Host has the Agent "reviewer", offered to start
      When I start a new Session
      Then the Agent picker reads "Default Agent"

  Rule: Choosing an Agent brings its Model and Thinking Level, which I can still change

    @web
    Scenario: Choosing an Agent sets the Model to its own
      Given the Host has the Agent "designer" on "Claude Opus 5.5" at "high"
      When I choose "designer" in the Agent picker
      Then the Model reads "Claude Opus 5.5", as the Agent's
      And the thinking level is "high"

    @host
    Scenario: A Model I choose over the Agent's is the one it runs on
      Given the Host has the Agent "designer" on "Claude Opus" at "high"
      When I start a Session as "designer" on "Claude Sonnet"
      Then the Session runs on "Claude Sonnet"

    @host
    Scenario: An Agent with no Model of its own runs on the Default Model
      Given the default model is "Claude Sonnet"
      And the Host has the Agent "reviewer" with no Model
      When I start a Session as "reviewer"
      Then the Session runs on "Claude Sonnet"

  Rule: A Session keeps its Agent for its life

    @host
    Scenario: The Agent follows its instructions and uses only its tools
      Given the Host has the Agent "reviewer", whose tools only read
      When I start a Session as "reviewer"
      Then the Session's Agent follows the instructions of "reviewer"
      And the Session's Agent can't change a file

    @host
    Scenario: A Session wakes after a restart as the same Agent
      Given a Session started as "reviewer"
      When the Host restarts
      And I prompt the Session with "Look again"
      Then the Session's Agent is "reviewer"

    @host
    Scenario: A Fork or Clone keeps its original's Agent
      Given a Session started as "reviewer"
      When I clone the Session started as "reviewer"
      Then the Clone's Agent is "reviewer"

  Rule: A Session started as a Named Agent says so

    @web
    Scenario: The Rail and the Composer name the Agent
      Given a Session started as "designer"
      Then its row in the Rail is tagged "designer"
      And its Composer asks "Ask designer…"

    @web
    Scenario: A Session as the Default Agent has no tag
      Given a Session started as the Default Agent
      Then its row in the Rail has no Agent tag
      And its Composer asks "Ask the Agent…"

  Rule: A Session's Agents are the Host's and its Project's, and no one else's

    @host
    Scenario: A Project's Agent wins over the Host's of the same name
      Given the Host has the Agent "reviewer"
      And "tally" has the Agent "reviewer"
      Then a Session in "tally" can start as "reviewer" once, from "tally"

    @host
    Scenario: My own Agents elsewhere aren't offered
      Given I have the Agent "mine" in my home folder's .pi/agent/agents
      Then a Session can't start as "mine"

    @host
    Scenario: A Project can't replace the Default Agent
      Given "tally" has the Agent "default"
      Then a Session in "tally" can't start as "default"

  Rule: An Agent that can't be read isn't offered, and Settings says why

    @host
    Scenario: An Agent with a key Agents don't have isn't offered
      Given the Host has the Agent "walkthrough", whose AGENT.md has the key "surface"
      Then a Session can't start as "walkthrough"

    @host
    Scenario: An Agent without a description isn't offered
      Given the Host has the Agent "ship-it", whose AGENT.md has no description
      Then a Session can't start as "ship-it"

    @web
    Scenario: Settings shows a problem in place of the Agent
      Given the Host has the Agent "walkthrough", whose AGENT.md has the key "surface"
      When I open Settings at "Agents"
      Then "walkthrough" says "Not offered: its AGENT.md has a key Agents don't have, surface."

  Rule: Settings shows the Host's Agents and where they live

    @web
    Scenario: Settings lists the Host's Agents with how each is offered
      Given the Host has the Agent "reviewer", offered to start and to delegate to
      And the Host has the Agent "scout", offered to delegate to
      When I open Settings at "Agents"
      Then "reviewer" is marked "start" and "delegate"
      And "scout" is marked "delegate"

    @web
    Scenario: With no Agents, Settings says where to add one
      Given the Host has no Agents
      When I open Settings at "Agents"
      Then I see the Host's agents folder
      And it says "No Agents yet. Put a folder with an AGENT.md here, and the next Session can start as it or delegate to it."

    @desktop
    Scenario: Desktop can show the agents folder
      Given the Workbench in Desktop
      When I open Settings at "Agents"
      And I choose "Show in Finder"
      Then the Host's agents folder is shown in the Finder
