import type { Attachment, ConversationItem } from "@workbench/host-api"

/** A Prompt I sent, as ↑ brings it back: its text and what it carried. */
export type Recalled = { text: string; attachments: Attachment[] }

const carried = (p: Recalled) => p.attachments.map((a) => a.name).join("\n")
const same = (a: Recalled, b: Recalled) =>
  a.text === b.text && carried(a) === carried(b)

/**
 * The Prompts a Session's `items` hold, newest first: steered or queued as
 * much as sent. The same Prompt twice in a row is there once.
 */
export function recallable(items: readonly ConversationItem[]): Recalled[] {
  const prompts = items.flatMap((item) =>
    item.kind === "prompt"
      ? [{ text: item.text, attachments: item.attachments ?? [] }]
      : []
  )
  return prompts
    .reverse()
    .filter((prompt, i, all) => i === 0 || !same(prompt, all[i - 1]!))
}

/**
 * Where ↑ or ↓ goes from the Prompt at `from`, of `count`: -1 is the empty
 * Composer, past the newest. Past the oldest, ↑ stays on it. Undefined if
 * the key isn't recall's: ↓ in the empty Composer, or nothing to recall.
 */
export function step(
  from: number,
  key: "ArrowUp" | "ArrowDown",
  count: number
) {
  if (key === "ArrowDown") return from === -1 ? undefined : from - 1
  if (!count) return undefined
  return Math.min(from + 1, count - 1)
}
