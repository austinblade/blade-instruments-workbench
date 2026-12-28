import type { Event } from "@workbench/host-api"

/*
 * What a Session's Agent keeps word for word when it compacts (adr/0016,
 * Keep the person's words), from its Events: every Prompt it read, a
 * Steer as much as any; the summaries its earlier Compactions made; and
 * the files its Tool Calls read and changed.
 */

/** What a Compaction keeps, as the Agent Runtime's port has it. */
export type Kept = {
  prompts: string[]
  /** How many Prompts between the first and the newest were left out. */
  summarised: number
  summaries: string[]
  read: string[]
  changed: string[]
}

/** A Prompt longer than this, in tokens, keeps only its start and end. */
export const CLIP_AT = 2_000

/** Tokens, roughly: four characters each. */
const tokensIn = (text: string) => Math.ceil(text.length / 4)

/** What a Session with these Events keeps, when it compacts at `budget`. */
export function keptOf(events: readonly Event[], budget: number): Kept {
  const prompts: string[] = []
  const summaries: string[] = []
  const read = new Set<string>()
  const changed = new Set<string>()
  for (const event of events)
    if (event.type === "prompted" || event.type === "steered")
      prompts.push(clipped(event.text))
    else if (event.type === "compacted" && event.summary && !event.failed)
      summaries.push(event.summary)
    else if (event.type === "tool_call_started" && event.kind === "read")
      read.add(event.target)
    else if (event.type === "tool_call_started" && event.kind === "change")
      changed.add(event.target)
  const { kept, summarised } = capped(prompts, budget / 4)
  return {
    prompts: kept,
    summarised,
    summaries,
    read: [...read],
    changed: [...changed],
  }
}

/** A Prompt within CLIP_AT tokens: its start and end, saying so. */
export function clipped(text: string) {
  const over = tokensIn(text) - CLIP_AT
  if (over <= 0) return text
  // Each end keeps just under half, leaving room for the note.
  const end = CLIP_AT * 2 - 60
  const cut = tokensIn(text.slice(end, -end))
  return `${text.slice(0, end)}\n\n[… about ${cut} tokens clipped from the middle of this Prompt …]\n\n${text.slice(-end)}`
}

/**
 * The first Prompt, and then the newest that fit within `cap` tokens
 * together; how many between them didn't.
 */
function capped(prompts: string[], cap: number) {
  const [first, ...rest] = prompts
  if (first === undefined) return { kept: [], summarised: 0 }
  let used = tokensIn(first)
  let from = rest.length
  while (from > 0 && used + tokensIn(rest[from - 1]!) <= cap) {
    from -= 1
    used += tokensIn(rest[from]!)
  }
  return { kept: [first, ...rest.slice(from)], summarised: from }
}
