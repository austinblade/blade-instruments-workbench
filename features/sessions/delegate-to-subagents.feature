Feature: Delegate to Subagents
  I want a Session's Agent to hand work to Named Agents as Subagents, each
  in a Session of its own, so independent pieces run side by side while the
  Agent keeps working, and I can watch, steer or stop any of them as I would
  any Session. A Delegation ends when every Subagent has settled, and their
  Reports go back to the Agent together. A Report is never passed off as
  finished when its Subagent didn't finish.

  Not checked automatically:
    How the Subagents view in the Canvas looks, and the Delegation and
    Report cards in the Transcript. Reviewed on the design board
    ("Subagents — the Canvas view", "Subagents — Canvas extras" and
    "Transcript — Delegation and Report cards").

  Rule: The Agent can delegate to the Agents offered to delegate to
    It is offered Delegation only while there is an Agent to delegate to,
    and starts at most six Subagents at once.

    @host
    Scenario: The Agent is told which Agents it can delegate to
      Given the Host has the Agent "scout", offered to delegate to
      And the Host has the Agent "designer", offered to start
      When I start a Session
      Then its Agent can delegate to "scout"
      And it can't delegate to "designer"

    @host
    Scenario: A Delegation to an Agent that isn't offered is refused
      Given the Host has the Agent "scout", offered to delegate to
      And a Session
      When its Agent delegates to "nobody"
      Then the Delegation is refused, naming the Agents it can delegate to
      And no Subagent starts

  Rule: Each Subagent works in a Session of its own, linked to the one that delegated

    @host
    Scenario: A Delegation starts one Session per Subagent, each with its Brief
      Given the Host has the Agent "scout", offered to delegate to
      And the Host has the Agent "researcher", offered to delegate to
      And a Session in "~/tally"
      When its Agent delegates to "scout" with "map the importer" and to "researcher" with "how does csv-parse handle BOMs"
      Then two Sessions start in "~/tally", as "scout" and "researcher"
      And each one's first Prompt is its Brief
      And each is linked to the Session that delegated, and to its place in the Delegation

    @web
    Scenario: The Rail keeps Subagents under the Session that delegated
      Given a Session that delegated to "scout" and "researcher"
      Then its row in the Rail reads "2 Subagents"
      And the Subagents' Sessions aren't listed beside it

  Rule: The Agent goes on while its Subagents work, and their Reports come back together

    @host
    Scenario: The Agent isn't held up by a Delegation
      Given the Host has the Agent "scout", offered to delegate to
      And a Session whose Agent is working
      When its Agent delegates to "scout"
      Then the Agent's Tool Call ends at once, saying the Subagent started
      And the Agent goes on with its Run

    @host
    Scenario: The Reports come back as one Prompt when the last Subagent settles
      Given a Session whose Agent delegated to "scout" and "researcher"
      When "scout" settles with "the importer is in src/import.ts"
      Then the Session has no Prompt from the Delegation yet
      When "researcher" settles with "it strips a BOM by default"
      Then the Session is prompted once, with both Reports, each under its Subagent's name

    @host
    Scenario: The Reports wait their turn behind a working Run
      Given a Session whose Agent delegated to "scout"
      And the Session's Agent is working on "Write the README"
      When "scout" settles
      Then the Reports are a queued Prompt
      And they're delivered when the Run settles

  Rule: A Report whose Subagent didn't finish is marked partial

    @host
    Scenario: A Subagent I stop hands back a partial Report
      Given a Session whose Agent delegated to "scout"
      When I stop "scout"
      Then "scout"'s Report is marked partial, as stopped
      And it carries what "scout" had written so far

    @host
    Scenario: A Subagent that runs past its time limit is stopped
      Given the Host has the Agent "scout" with a time limit of 10 minutes
      And a Session whose Agent delegated to "scout"
      When "scout" is still working 10 minutes later
      Then the Host stops "scout"
      And "scout"'s Report is marked partial, as out of time

    @host
    Scenario: A restart ends a Delegation with partial Reports
      Given a Session whose Agent delegated to "scout"
      When the Host restarts while "scout" is working
      Then "scout"'s Report is marked partial, as interrupted
      And the Reports wait as a queued Prompt in the Session that delegated

  Rule: I can read, steer, stop and answer a Subagent as any Session

    @web
    Scenario: Opening a Subagent shows its Session
      Given a Session whose Agent delegated to "scout"
      When I open scout from the Canvas
      Then I see scout's Transcript, its Brief and its Report so far
      And I can steer or stop it

    @host
    Scenario: A Subagent's Question is mine to answer
      Given a Session whose Agent delegated to "worker"
      When "worker" asks "Keep the old flag?"
      Then the Question waits for me, in "worker"'s Session
      And the Session that delegated needs me

    @web
    Scenario: Stop all stops every Subagent of a Delegation
      Given a Session whose Agent delegated to "scout" and "researcher"
      When I choose "Stop all" in the Canvas
      Then scout and researcher are stopped
      And both Reports are marked partial

  Rule: A Subagent that changes files does it on its own Worktree

    @host
    Scenario: A Subagent that writes gets a Worktree of its own
      Given the Host has the Agent "worker", whose tools change files
      And a Session in the repository "~/tally"
      When its Agent delegates to "worker"
      Then "worker"'s Session runs on a new Worktree of "~/tally"
      And a change "worker" makes isn't in the Session that delegated's folder

    @host
    Scenario: A Subagent's changes are merged only when asked
      Given a Session whose Agent delegated to "worker", which settled with changes
      When the Agent asks to merge "worker"'s changes
      Then "worker"'s changes are in the Session that delegated's folder
      And "worker"'s Worktree is removed
      And "worker" is listed as merged

    @host
    Scenario: A Subagent that only reads works in the same folder
      Given the Host has the Agent "scout", whose tools only read
      And a Session in "~/tally"
      When its Agent delegates to "scout"
      Then "scout"'s Session runs in "~/tally" itself

  Rule: The Canvas shows a Session's Subagents and what they're doing

    @web
    Scenario: The Subagents view lists each Delegation's Subagents
      Given a Session whose Agent delegated to "scout", "researcher" and "worker"
      And the Host lists "worker" first
      When I open its Subagents in the Canvas
      Then I see one row per Subagent, under its Delegation, in the order it delegated them
      And each shows its Agent, its Status, its Model and how long it has run

    @web
    Scenario: Choosing a Session's Subagents in the Rail shows them in the Canvas
      Given a Session that delegated to "scout" and "researcher"
      And I'm reading another Session
      When I choose its Subagents in the Rail
      Then the Session that delegated is open, with its Subagents in the Canvas

    @web
    Scenario: A settled Subagent shows the start of its Report
      Given a Session whose Agent delegated to "scout", which settled with "the importer is in src/import.ts"
      When I open its Subagents in the Canvas
      Then scout's row shows "the importer is in src/import.ts"

  Rule: The Canvas totals what a Session's Subagents have used
    Each Subagent's row says its tokens and cost, and the top of the view
    sums them. What isn't known yet isn't counted as zero.

    @host
    Scenario: A Session is listed with what it has used
      Given a Session whose Agent delegated to "scout"
      When "scout"'s Agent says it has used 38000 tokens, costing $0.03
      Then "scout" is listed as having used 38000 tokens, costing $0.03

    @web
    Scenario: The Subagents View totals its Subagents' Usage
      Given a Session whose Subagents "scout" and "worker" have used 38000 and 102000 tokens, costing $0.03 and $0.27
      When I open its Subagents in the Canvas
      Then the totals read "2 Subagents", "140k tokens" and "$0.30"
      And scout's row reads "38k tok · $0.03"

  Rule: A writer's Worktree shows in its row, and whether it was merged

    @web
    Scenario: A writer's row shows its branch, then whether it was merged
      Given a Session whose Agent delegated to "worker", on the branch "subagent/worker-0ozp"
      When I open its Subagents in the Canvas
      Then worker's row shows the branch "subagent/worker-0ozp"
      And it reads "not merged" once worker settles
      And it reads "merged" once the Agent merges it

  Rule: I can answer a Subagent's Question from the Canvas
    Its Question shows in its row, as it does in its own Session, and
    answering it there doesn't take me away from the Session I'm in.

    @web
    Scenario: A Subagent's Question is answered in its row
      Given a Session whose Subagent "researcher" asks "Should quoted newlines be allowed?"
      When I open its Subagents in the Canvas
      And I answer "Yes" in researcher's row
      Then researcher's Agent gets "Yes"
      And the Session that delegated is still open

    @web
    Scenario: A written answer has the row's width
      Given a Session whose Subagent "researcher" asks for a written answer
      When I open its Subagents in the Canvas
      And I write "only the fixtures" in researcher's row, and answer
      Then researcher's Agent gets "only the fixtures"

    @web
    Scenario: A Question that closes while I write says what wasn't sent
      Given a Session whose Subagent "researcher" asks for a written answer
      When I open its Subagents in the Canvas
      And I write "only the fixtures" in researcher's row
      And another Client answers researcher's Question
      Then researcher's row says "only the fixtures" wasn't sent

  Rule: The Transcript shows a Delegation as a card of its Subagents
    The card stands where the Agent delegated, and its rows stay live.

    @web
    Scenario: A Delegation shows each Subagent with its Brief and Status
      Given a Session whose Agent delegated to "scout" and "worker"
      When I read its Transcript
      Then a Delegation card lists "scout" and "worker", each with its Brief and Status
      And choosing "scout" opens its Session

  Rule: The Reports come back as a card, not as a Prompt of mine
    The Prompt the Host sent is still kept, word for word, behind
    "Show as sent".

    @host
    Scenario: The Prompt with the Reports says whose it is, even after it waited
      Given a Session whose Agent delegated to "scout" and "worker"
      And the Session's Agent is working on "Write the README"
      When "scout" settles with "the importer is in src/import.ts"
      And "worker" settles with "the export writes its header"
      And the Session's Agent settles
      Then the Prompt that starts its next Run is the Delegation's Reports
      And each Report keeps its Subagent's Brief and what it said

    @web
    Scenario: Each Report shows its start, and opens in full
      Given a Session whose Subagents "scout" and "worker" have reported
      When I read its Transcript
      Then a Report card shows each Subagent's Brief and the start of its Report
      And choosing the Report of "worker" shows all of it

    @web
    Scenario: A partial Report says why, and the card shows what was sent
      Given a Session whose Subagent "scout" was stopped before it reported
      When I read the Report card
      Then the Report of "scout" is marked "partial · stopped"
      And "Show as sent" shows the Prompt the Agent read

  Rule: The Agent is told to size each Brief so its Subagent finishes without compacting
    A Brief that fits in one context does better than any summary, so the
    Agent is told each Subagent's Context Budget, and to split work across
    more Subagents rather than give one a long task (adr/0014).

    @host
    Scenario: The Agent is told where each Agent it can delegate to compacts
      Given the Host has the Agent "scout", offered to delegate to, on a Model that compacts at 160k
      When I start a Session
      Then its Agent is told "scout" compacts at 160k
      And it is told to split work across more Subagents rather than give one a long task

  Rule: A Subagent that compacted says so, in its Report and its row
    It still compacts at its budget, without stopping, and its Brief is kept
    word for word.

    @host
    Scenario: A Report counts its Subagent's Compactions
      Given a Session whose Agent delegated to "scout"
      When "scout" compacts twice and settles
      Then "scout"'s Report says it compacted twice

    @host
    Scenario: A Subagent's Brief survives its Compaction
      Given a Session whose Agent delegated to "scout" with "map the importer"
      When "scout" compacts
      Then "scout"'s context still holds "map the importer", word for word

    @web
    Scenario: A Subagent that compacted is marked in its row
      Given a Session whose Subagent "scout" compacted twice
      When I open its Subagents in the Canvas
      Then scout's row is marked "compacted 2×"

  Rule: A Subagent can't delegate

    @host
    Scenario: A Subagent isn't offered Delegation
      Given a Session whose Agent delegated to "scout"
      Then "scout" can't delegate
