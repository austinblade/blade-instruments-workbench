---
status: accepted
date: 2026-12-23
---

# A Context Budget sets when the Agent compacts, and the summary keeps the person's words

A person keeps one Session going for a long task. pi's own compaction is
on in every Session today, by accident: nothing turns it off. pi compacts
when 16k tokens are left, which is 984k on a 1M Model. Every request before
that re-sends a nearly full context, the most expensive stretch, and where
models do worst. Then pi rewrites everything but the last 20k tokens into
one summary, partly from its previous summary. So each pass loses a little
more, including constraints the person gave once.

On the claude bridge (adr/0012), Claude Code's own compaction is off
(`DISABLE_AUTO_COMPACT`). pi owns compaction there too, and its summary
calls are separate queries that the prompt cache doesn't cover.

## Decisions

- **A Context Budget in tokens, not a percentage of the window.** The
  budget is the most context a Session carries before it compacts. By
  default it is `min(400k, 80% of the window)`: 400k on a 1M Model, 160k
  on 200k and 102k on 128k. It is a Host-wide setting with an override per
  Model. The adapter gives it to pi as `compaction.modelOverrides`, with
  `reserveTokens = window − budget`, in pi's private settings (adr/0004).
  pi still compacts on its own when the provider says the context is too
  long.
- **How pi takes it.** pi reads its settings only as a child starts or
  reloads, and has no RPC for a reserve. So a child whose budget changed
  reloads through the adapter's private extension, once it is idle, and
  its Agent Tools are registered again after. Whether a Session compacts
  at all is pi's `set_auto_compaction`, sent to each child after it starts
  or reloads. The adapter also keeps a quarter of the budget unsummarised
  (`keepRecentTokens`), never more than pi's 20k, so a small budget still
  has something to compact.
- **Compact now during a Run uses pi's `turn_end` hook.** pi's own
  `compact` aborts a Run that is going. So the adapter's private extension
  takes Compact now instead: at the end of the next turn that goes on to
  another, it adds a compaction entry of its own, summarising everything
  before that turn, and the Run carries on. pi emits no compaction events
  for it, so the extension tells the adapter. If the Run ends first, the
  adapter compacts once it settles.
- **The Host says what is kept.** It reads the Prompts, the earlier
  summaries and the files from the Session's Events, and the Agent Runtime
  asks it (`keepWith`) as a Session compacts. The Prompts kept take at
  most a quarter of the budget: the first, then the newest that fit. A
  Prompt over 2k tokens keeps its start and end. `compacted` carries the
  span's summary, which is where the Host finds the earlier ones.
- **A Run doesn't stop to compact.** The pinned pi checks the budget
  between turns: after a batch of tool results, before the next reply. It
  compacts there, and the same Run carries on. An overflow compacts and
  retries. A Run still settles only on pi's `agent_settled`. driver's
  autopilot had to restart a Run after each compaction, because older pi
  compacted at the threshold and stopped. The smoke proves the new
  behaviour before the workbench relies on it.
- **Our summary keeps the person's words.** The adapter answers pi's
  `session_before_compact` with its own summary, made of three parts:
  - **Every Prompt the person sent, word for word.** It is copied in code,
    not by the model. A Subagent's Brief is its first Prompt, so the Brief
    survives every compaction. A long Prompt is clipped, with a note saying so.
  - **The new span, summarised and appended.** The model summarises only
    what this compaction removes. Its summary is added after the previous
    one, which is kept as it is, never summarised again. The format:
    intent, decisions and why, failed approaches, open questions, next
    step.
  - **The files read and changed,** from the Tool Calls, in code.
- **Compaction is seen.** pi's compaction events become Events. The
  Transcript shows a quiet mark: "Compacted · 412k → 38k". Its reason (the
  budget, an overflow, or a person) is kept, not shown. The mark can appear in the middle
  of a Run's Tool Calls. Usage gains the context's tokens,
  the window, the budget, and the cached and written tokens of the last
  request. The context meter measures against the budget, not the window.
  A person can compact now, and turn automatic compaction off for a
  Session.
- **A Subagent should finish without compacting.** A Brief that fits in
  one context does better than any summary. The Delegation tool's guidance
  tells the Agent to size each Brief to finish well inside the Subagent's
  budget, and to split work across more Subagents rather than give one a
  long task. Compaction is the backup. A Subagent's Report says how many
  times it compacted, and its row in the Canvas marks a Subagent that
  did. That way the
  person and the delegating Agent see a Brief that was too big. Those
  counts are also the measurement for tuning Briefs.
- **Behind the port.** The port gains the Context Budget and the operation
  `compact`, which adr/0003 anticipates. The Fake Runtime simulates a
  compaction for the Scenarios.

## Considered, not now

Each idea below waits until measurements ask for it. Measure for a few
weeks first: how often Sessions compact, what each compaction costs, and
whether the Agent forgets things after one.

- **Clear old tool results** at the end of a Run, replacing each with a
  stub of its call. This is cheap and has no model call. Add it if long
  stretches between compactions prove expensive.
- **Digests**: summarise the oldest span in place, before the budget is
  reached. They involve the most machinery, and the evidence for them is
  one preprint testing its authors' own method.
- **Pins**: constraints a person marks so they're never summarised.
  Keeping every Prompt word for word covers most of this. Add Pins if a
  constraint is still lost, for example one the Agent agreed to in its own
  words.
- **Spill large tool results to a file.** pi's tools already cut their
  output and save the rest to a file.
- **A Recall tool over the Event Log.** The Agent can re-run a `read`;
  Recall matters only once Clear exists.
- **Turn off pi's cache warming** (`cacheWarming: "idle"`). Decide this
  once cached and written tokens are measured.
- **One full rewrite in the background**, as GitHub Copilot does, and
  **letting the Agent choose when to compact.** Neither shows a clear win
  over a sensible budget.

## Consequences

- Two Features, in order:
  1. **See the context**: the budget, the meter, the compaction mark,
     compact now, and auto on or off. This alone fixes the 1M case.
  2. **Keep the person's words**: our summary.
- The summary call is uncached on the bridge, whichever Model writes it.
  The appended summaries grow by a few thousand tokens with each
  compaction. If that adds up, merge old summaries, rather than resummarise
  a summary.
- A Subagent (adr/0013) is a Session, so it gets the same budget. The
  Delegation tool's guidance, the Report's compaction count and the
  Canvas row's mark belong to Delegate to Subagents. Its Feature gains those Rules once
  this is accepted.
- Tuning needs evidence. Rework a conversation already forks a Session, so
  a Session can be forked at a compaction and compared with and without it.
- New words for `contexts/sessions/CONTEXT.md`: Context Budget, Compaction.
