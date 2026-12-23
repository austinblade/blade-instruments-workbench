Feature: Rework a conversation
  Sometimes a Prompt goes sideways, or I want to try a second approach from
  the same point. I can edit and resend a Prompt, retry it, fork from it, or
  clone the whole Session — always into a new Session that stays in the Rail
  so the original is never lost. The Document's Session menu also lets me
  rename, jump between forks, and export the conversation as HTML.

  Not checked automatically:
    How the Prompt action bar, Session menu, Forks submenu and Rename dialog
    look in light and dark mode. Reviewed on the design board
    ("Rework a conversation").

  Rule: Forking from a Prompt starts a new Session before it, leaving the original untouched

    @host
    Scenario: Forking before a Prompt keeps only the conversation before it
      Given a Session in "/repo" with two completed Prompts "First" and "Second"
      When I fork the Session before the second Prompt
      Then a new Session opens in "/repo" forked from the original
      And the new Session has only the first Prompt and its reply
      And the original Session still has both Prompts

    @host
    Scenario: Forking before the first Prompt starts an empty Session linked to the original
      Given a Session in "/repo" with a completed Prompt "First"
      When I fork the Session before the first Prompt
      Then a new Session opens in "/repo" forked from the original
      And the new Session has no Prompts yet

    @host
    Scenario: A fork keeps its parent's name until its own first Prompt
      Given a Session named "Fix the export flag"
      When I fork it before its first Prompt
      Then the fork is named "Fix the export flag"

    @host
    Scenario: A forked Session and its lineage survive a Host restart
      Given a Session in "/repo" with two completed Prompts "First" and "Second"
      And I forked the Session before the second Prompt
      When the Host restarts
      Then the forked Session still has only the first Prompt and its reply
      And the forked Session still names the original as its parent
      And prompting the forked Session continues from the first Prompt

    @host
    Scenario: Forking while a Run is going is refused
      Given a Session in "/repo" whose Agent is working on "Second"
      When I try to fork the Session before the first Prompt
      Then the Host refuses because a Run is going

    @web
    Scenario: Fork from here opens the new Session with an empty Composer and a link back
      Given a Session named "Token refresh" with Prompts "First" and "Second"
      When I choose Fork from here on "Second"
      Then the new Session is open with only "First" in the Transcript
      And the Transcript shows a link "Forked from Token refresh"
      And the Composer is empty
      And the Rail keeps both Sessions
      When I click "Forked from Token refresh"
      Then "Token refresh" is open again

  Rule: Editing or retrying a Prompt forks before it

    @web
    Scenario: Edit and send again forks before the Prompt and fills the Composer
      Given a Session named "Token refresh" with Prompt "First", then "Second" carrying "trace.log"
      When I choose Edit and send again on "Second"
      Then the new Session is open with only "First" in the Transcript
      And the Composer reads "Second" with attachment "trace.log"
      When I change the Composer to "Second, with timeout" and press Enter
      Then the new Session is prompted "Second, with timeout" with "trace.log"
      And "Token refresh" still has its original "Second" Prompt

    @web
    Scenario: Send again forks before the Prompt and prompts it right away
      Given a Session named "Token refresh" with Prompt "First", then "Second" carrying "trace.log"
      When I choose Send again on "Second"
      Then the new Session is open and prompted "Second" with "trace.log"
      And "Token refresh" stays untouched in the Rail

    @web
    Scenario: Copy on a Prompt copies its text
      Given a Session with Prompt "Explain reconnect"
      When I choose Copy on "Explain reconnect"
      Then the clipboard holds "Explain reconnect"

    @web
    Scenario: While a Run is going, Prompt rework actions are disabled but Copy stays on
      Given a Session whose Agent is working on "Second"
      Then Edit, Retry, and Fork on "Second" are disabled
      And Copy on "Second" is enabled

  Rule: Cloning a Session continues in a copy

    @host
    Scenario: Cloning copies the whole Conversation and links back to the original
      Given a Session in "/repo" with two completed Prompts "First" and "Second"
      When I clone the Session
      Then a new Session opens in "/repo" forked from the original
      And the new Session has both Prompts and their replies
      And the original Session stays untouched

    @host
    Scenario: Cloning while a Run is going is refused
      Given a Session in "/repo" whose Agent is working on "Second"
      When I try to clone the Session
      Then the Host refuses because a Run is going

    @web
    Scenario: Clone in the Session menu opens the copy and keeps the original
      Given a Session named "Token refresh" with Prompts "First" and "Second"
      When I open the Session menu and choose Clone
      Then a new Session is open with both "First" and "Second"
      And the Transcript shows a link "Forked from Token refresh"
      And the Rail keeps both Sessions

    @web
    Scenario: While a Run is going, Clone in the Session menu is disabled
      Given a Session whose Agent is working on "Second"
      When I open the Session menu
      Then Clone is disabled

  Rule: The Session menu shows a Session's forks and lets me rename it

    @web
    Scenario: Rename in the Session menu renames the Session
      Given a Session named "Token refresh"
      When I open the Session menu and choose Rename
      And I save the name "Reconnect queue"
      Then the Rail shows "Reconnect queue"

    @web
    Scenario: Forks lists the parent and children of this Session and opens them
      Given a Session named "Root" forked into "Branch A", which was forked into "Branch B"
      When I open "Branch A" and open Forks in the Session menu
      Then Forks shows "Root" under Forked from
      And Forks shows "Branch B" under Forked off this
      When I choose "Branch B" in Forks
      Then "Branch B" is open

    @web
    Scenario: A Session with no forks explains how forks are made
      Given a Session named "Fresh" with no forks
      When I open Forks in the Session menu
      Then Forks explains that editing, retrying, forking, or cloning keeps the original here

    @web
    Scenario: Rename and Forks stay available while a Run is going
      Given a Session whose Agent is working on "Second"
      When I open the Session menu
      Then Rename and Forks are enabled

  Rule: Exporting a Session produces a self-contained HTML file

    @host
    Scenario: Exporting returns one HTML document with the Conversation
      Given a Session named "Token refresh" with a Prompt, Thinking, a Tool Call, and a reply
      When I export the Session as HTML
      Then the export is a self-contained HTML document titled "Token refresh"
      And the export includes the Prompt, Thinking, Tool Call, and reply

    @web
    Scenario: Export as HTML downloads the Session even while a Run is going
      Given a Session named "Token refresh" whose Agent is working on "Second"
      When I open the Session menu and choose Export as HTML
      Then a file named "token-refresh.html" is downloaded
