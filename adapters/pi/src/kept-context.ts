import type { RuntimeKept } from "@workbench/agent-runtime"

/*
 * What a Compaction leaves in a pi Session's context (adr/0016): the
 * Prompts word for word, the summaries in order, and the files read and
 * changed, as the Host said to keep them (keep-extension.ts).
 */

/**
 * How a Model summarises the span a Compaction removes. The Prompts, the
 * earlier summaries and the files are kept beside it, so it leaves them out.
 */
export const SUMMARY_INSTRUCTIONS = `Summarise only the part of the conversation given here, for the Agent that carries on the work after it.

The person's Prompts, the summaries of earlier parts and the files read and changed are kept beside your summary, word for word, so don't repeat them.

Write it under these headings, each brief, leaving out any with nothing to say:

## Intent
What the person is trying to get done, as this part moved it on.

## Decisions
What was decided, and why.

## Failed approaches
What was tried and didn't work, and why, so it isn't tried again.

## Open questions
What is still unknown or waiting on the person.

## Next step
What the Agent was about to do.`

/** What the summariser is told: ours, and what a person asked it to keep. */
export const summaryInstructions = (focus?: string) =>
  focus
    ? `${SUMMARY_INSTRUCTIONS}\n\nThe person asked that the summary keep this: ${focus}`
    : SUMMARY_INSTRUCTIONS

/** The context a Compaction leaves: what was kept, and its own `summary`. */
export function keptContext(kept: RuntimeKept, summary: string): string {
  const summaries = [...kept.summaries, summary]
  return [
    "# The Session so far",
    "This Session's context was compacted. What follows takes the place of what was removed.",
    "## What the person asked, word for word",
    ...prompts(kept),
    "## What happened, summarised in order",
    ...summaries.map(
      (text, n) =>
        `### Part ${n + 1}${n === summaries.length - 1 ? " (latest)" : ""}\n\n${text.trim()}`
    ),
    ...files(kept),
  ].join("\n\n")
}

function prompts({ prompts, summarised }: RuntimeKept) {
  const quoted = prompts.map(
    (text, n) => `### Prompt ${n + 1}\n\n<prompt>\n${text}\n</prompt>`
  )
  if (!summarised) return quoted
  const note = `(${summarised} ${summarised === 1 ? "Prompt" : "Prompts"} after the first are left to the summaries below.)`
  return [quoted[0]!, note, ...quoted.slice(1)]
}

function files({ read, changed }: RuntimeKept) {
  if (!read.length && !changed.length) return []
  const list = (label: string, paths: readonly string[]) =>
    paths.length ? [`${label}:\n${paths.map((p) => `- ${p}`).join("\n")}`] : []
  return ["## Files", ...list("Read", read), ...list("Changed", changed)]
}
