Feature: Keep the person's words
  I want what I told the Agent to survive every Compaction exactly as I
  said it, so a long Session doesn't drift from a constraint I gave once,
  and a Subagent never loses its Brief. What the Agent did in between may
  be summarised; what I asked may not (adr/0016).

  Not checked automatically:
    How well a Model summarises a span, and that the summary follows its
    headings: intent, decisions and why, failed approaches, open
    questions, next step. The smoke checks pi compacts with our summary,
    and compacts between turns when I compact during a Run.

  Rule: Every Prompt I sent is kept word for word
    A Steer is a Prompt, and a Subagent's Brief is its first Prompt. A
    Prompt longer than 2k tokens keeps its start and end, and says it was
    clipped.

    @host
    Scenario: A constraint from the first Prompt survives two Compactions
      Given I prompted "Never touch the migrations folder" and then 3 more Prompts
      When the Agent compacts twice
      Then its context still holds all 4 Prompts, word for word, in order

    @host
    Scenario: A Steer is kept like any Prompt
      Given I steered a Run with "Call it --format"
      When the Agent compacts
      Then its context still holds "Call it --format"

    @host
    Scenario: A long Prompt is clipped, saying so
      Given I prompted with a 6k-token log pasted in
      When the Agent compacts
      Then its context holds the start and end of that Prompt
      And says the middle was clipped

  Rule: The Prompts kept take at most a quarter of the Context Budget
    The first Prompt is always kept, then the newest that fit. The
    Prompts between are left to the summaries, and the context says how
    many.

    @host
    Scenario: Many Prompts keep the first and the newest
      Given a Session with a Context Budget of 40k
      And I sent 12 Prompts of 1500 tokens each
      When the Agent compacts
      Then its context holds my first Prompt and my newest 5, word for word
      And says 6 Prompts between them are summarised

  Rule: A Compaction summarises only what it removes, after the summaries before it
    An earlier summary is kept as it was, never summarised again.

    @host
    Scenario: The second Compaction appends to the first
      Given the Agent has compacted once
      When it compacts again
      Then its context holds the first summary unchanged
      And after it, a summary of only what the second Compaction removed

  Rule: The files the Agent read and changed are kept
    Taken from its Tool Calls, not from the summary.

    @host
    Scenario: The Agent still knows which files it touched
      Given the Agent read "src/cli/output.ts" and changed "src/cli/flags.ts"
      When it compacts
      Then its context lists "src/cli/output.ts" as read
      And lists "src/cli/flags.ts" as changed
