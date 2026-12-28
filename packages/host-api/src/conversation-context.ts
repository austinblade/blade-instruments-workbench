import type { Conversation, ConversationItem } from "./conversation-items.ts"
import type { Event } from "./events.ts"

/*
 * A Session's conversation as its Agent's context changes (adr/0016): what
 * it says it used, each Compaction as it goes and once done, and whether
 * it compacts automatically. conversation.ts folds the rest.
 */

/** Events about the Agent's context (adr/0016). */
export const CONTEXT_EVENTS = new Set<Event["type"]>([
  "usage",
  "compacting",
  "compacted",
  "compacts_automatically",
])

/** The conversation once its Agent said what it used, or compacted. */
export function foldContext(
  conversation: Conversation,
  event: Event
): Conversation {
  switch (event.type) {
    case "usage": {
      const { compaction, ...rest } = conversation
      // What the Agent says now replaces the estimate, unless it still works.
      return compaction?.state === "compacting"
        ? { ...conversation, usage: event.usage }
        : { ...rest, usage: event.usage }
    }
    case "compacting":
    case "compacted":
      return withCompaction(conversation, event)
    case "compacts_automatically":
      return { ...conversation, compactsAutomatically: event.on }
    default:
      return conversation
  }
}

/**
 * The conversation as its Agent compacts, or once it has: the Compaction is
 * marked where it began, and counted once it's done.
 */
function withCompaction(
  conversation: Conversation,
  event: Extract<Event, { type: "compacting" | "compacted" }>
): Conversation {
  const { items, compactions = 0 } = conversation
  if (event.type === "compacting")
    return {
      ...conversation,
      items: [
        ...items,
        { kind: "compaction", reason: event.reason, state: "compacting" },
      ],
      compaction: { state: "compacting" },
    }
  const { compaction: _, ...rest } = conversation
  const item: ConversationItem = {
    kind: "compaction",
    reason: event.reason,
    ...(event.before !== undefined && { before: event.before }),
    ...(event.after !== undefined && { after: event.after }),
    state: event.failed ? "failed" : "done",
  }
  const at = items.findLastIndex(
    (i) => i.kind === "compaction" && i.state === "compacting"
  )
  const marked = at === -1 ? [...items, item] : items.with(at, item)
  if (event.failed) return { ...rest, items: marked }
  return {
    ...rest,
    items: marked,
    compaction: {
      state: "compacted",
      ...(event.after !== undefined && { after: event.after }),
    },
    compactions: compactions + 1,
  }
}
