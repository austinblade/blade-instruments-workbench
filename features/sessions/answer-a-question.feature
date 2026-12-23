Feature: Answer a Question
  Whenever the Agent needs me, it asks a Question and waits. I answer from any
  window, and the Run carries on.

  Not checked automatically:
    How a Question looks. Reviewed on the design board ("Answer a Question").

  Rule: While a Question waits, its Session is blocked and the Question sits above the Composer

    @host
    Scenario: A waiting Question blocks its Session
      Given a Session in "~/dev/tally"
      And the Agent will ask "Run rm -rf dist?" with the choices "Allow once" and "Block"
      When I prompt "Clean the build output"
      Then the Session is blocked

    @web
    Scenario: The Question sits above the Composer, and I can still steer
      Given a Session in "~/dev/tally" whose Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      When I open that Session
      Then the Document shows the Question "Run rm -rf dist?" above the Composer
      And the Composer can steer the Agent

  Rule: A Question that arrives takes my keys, unless I'm writing

    @web
    Scenario: A Question that arrives while I write leaves me writing
      Given a Session in "~/dev/tally" whose Agent is working
      And I write "and keep the" in the Composer
      When the Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      Then the Document shows the Question "Run rm -rf dist?" above the Composer
      And I'm still writing in the Composer

    @web
    Scenario: A Question that arrives while I'm not writing takes my keys
      Given a Session in "~/dev/tally" whose Agent is working
      When the Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      Then "Allow once" has my keys

  Rule: Any Client can answer; the first answer wins and the Question closes everywhere

    @host
    Scenario: The first answer wins
      Given a Session in "~/dev/tally" whose Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      And two Clients attached to it
      When the first Client answers "Allow once"
      And the second Client answers "Block"
      Then the Agent receives "Allow once"
      And the second Client is told the Question was already answered

    @web
    Scenario: A Question answered elsewhere closes here
      Given a Session in "~/dev/tally" whose Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      And I have that Session open
      When another Client answers "Allow once"
      Then the Document no longer shows the Question

  Rule: Dismissing a Question answers it with nothing

    @host
    Scenario: A dismissed Question gives the Agent no answer
      Given a Session in "~/dev/tally" whose Agent asks "Name the new export format"
      When I dismiss the Question
      Then the Agent receives no answer
      And the Session is working

  Rule: A Question with a time limit answers itself when time runs out

    @host
    Scenario: An unanswered Question times out
      Given a Session in "~/dev/tally" whose Agent asks "Run rm -rf dist?" with a time limit of 1 second
      When 1 second passes without an answer
      Then the Agent receives no answer
      And the Conversation shows "Run rm -rf dist?" went unanswered

  Rule: An answered Question stays in the Conversation with its answer

    @web
    Scenario: The Transcript keeps the Question and its answer
      Given a Session in "~/dev/tally" whose Agent asks "Run rm -rf dist?" with the choices "Allow once" and "Block"
      And I have that Session open
      When I choose "Allow once"
      Then the Transcript shows "Run rm -rf dist?" answered "Allow once"
