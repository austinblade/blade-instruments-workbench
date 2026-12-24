import {
  convertToLlm,
  estimateTokens,
  serializeConversation,
  type ExtensionAPI,
  type ExtensionContext,
} from "@earendil-works/pi-coding-agent"
import type { RuntimeKept } from "@workbench/agent-runtime"

import { keptContext, summaryInstructions } from "./kept-context.ts"

/*
 * The adapter's private extension for Keep the person's words (adr/0014).
 * pi's own compaction asks it for the summary: it asks the Host what to
 * keep word for word, has the Session's Model summarise only the span
 * being removed, and writes both into the context (kept-context.ts).
 *
 * pi's own `compact` aborts a Run, so a person's Compact now during one
 * comes here instead (COMPACT_AT_TURN_END): at the end of the next turn
 * that goes on to another, it compacts everything before that turn, and
 * the Run carries on. pi says nothing of a Compaction made that way, so
 * it tells the adapter (COMPACTION).
 */

/** The `input` title that asks the adapter what the Host keeps. */
export const KEEP = "workbench:keep"
/** The `notify` prefix of a Compaction this extension made, as an Event. */
export const COMPACTION = "workbench:compaction:"
/** Compact at the end of the current turn, if the Run goes on. */
export const COMPACT_AT_TURN_END = "workbench-compact-at-turn-end"

type Messages = Parameters<typeof convertToLlm>[0]

/** Where the Workbench keeps its own summary in a pi Compaction. */
export type KeepDetails = { workbench: string }

async function kept(ctx: ExtensionContext): Promise<RuntimeKept> {
  const wire = await ctx.ui.input(KEEP, undefined, { timeout: 15_000 })
  if (wire === undefined) throw new Error("The Workbench didn't say")
  return JSON.parse(wire) as RuntimeKept
}

/**
 * The Session's Model summarises `messages`, and only them, keeping what
 * a person said to (`focus`), if they did.
 */
async function summarise(
  ctx: ExtensionContext,
  messages: Messages,
  signal?: AbortSignal,
  focus?: string
) {
  const model = ctx.model
  if (!model) throw new Error("The Session has no Model")
  const conversation = serializeConversation(convertToLlm(messages))
  const response = await ctx.modelRegistry.complete(
    model,
    {
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `${summaryInstructions(focus)}\n\n<conversation>\n${conversation}\n</conversation>`,
            },
          ],
          timestamp: Date.now(),
        },
      ],
    },
    { maxTokens: 8_192, signal, cacheRetention: "none" }
  )
  const summary = response.content
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("\n")
    .trim()
  if (!summary) throw new Error("The summary was empty")
  return { summary, usage: response.usage }
}

const tokensOf = (messages: Messages) =>
  messages.reduce((sum, message) => sum + estimateTokens(message), 0)

export default function (pi: ExtensionAPI) {
  /** A person asked to compact at the end of the turn: with what to keep. */
  let asked: { focus?: string } | undefined

  pi.on("session_before_compact", async (event, ctx) => {
    const { preparation, signal, customInstructions } = event
    try {
      const keep = await kept(ctx)
      const { summary, usage } = await summarise(
        ctx,
        [...preparation.messagesToSummarize, ...preparation.turnPrefixMessages],
        signal,
        customInstructions
      )
      const details: KeepDetails = { workbench: summary }
      return {
        compaction: {
          summary: keptContext(keep, summary),
          firstKeptEntryId: preparation.firstKeptEntryId,
          tokensBefore: preparation.tokensBefore,
          usage,
          details,
        },
      }
    } catch (error) {
      if (signal.aborted) return { cancel: true }
      // pi's own summary, rather than none.
      ctx.ui.notify(`Workbench summary failed: ${String(error)}`, "warning")
      return undefined
    }
  })

  pi.registerCommand(COMPACT_AT_TURN_END, {
    description: "Compact at the end of the current turn",
    async handler(args) {
      asked = { ...(args.trim() && { focus: args.trim() }) }
    },
  })
  pi.on("agent_settled", () => {
    // The adapter compacts a Run that ended first, itself.
    asked = undefined
  })

  pi.on("turn_end", async (event, ctx) => {
    if (!asked || event.outcome !== "completed" || !event.toolResults.length)
      return
    const { focus } = asked
    asked = undefined
    const tell = (said: Record<string, unknown>) =>
      ctx.ui.notify(COMPACTION + JSON.stringify(said), "info")
    const messages = event.context.contextMessages
    // This turn stays, for the next request; the rest before it goes.
    const at = messages.findLastIndex((m) => m.role === "assistant")
    const span = messages
      .slice(0, Math.max(at, 0))
      .filter((m) => m.role !== "compactionSummary")
    if (!span.length) return
    tell({ type: "compacting", reason: "asked" })
    try {
      const keep = await kept(ctx)
      const { summary, usage } = await summarise(ctx, span, ctx.signal, focus)
      const context = keptContext(keep, summary)
      const before = tokensOf(messages)
      const after = Math.ceil(context.length / 4) + tokensOf(messages.slice(at))
      const details: KeepDetails = { workbench: summary }
      tell({ type: "compacted", reason: "asked", before, after, summary })
      return {
        entries: [
          ...event.entries,
          {
            type: "compaction" as const,
            summary: context,
            firstKeptEntryId: event.messageEntryId,
            usage,
            details,
          },
        ],
      }
    } catch (error) {
      tell({ type: "compacted", reason: "asked", failed: true })
      ctx.ui.notify(`Workbench compaction failed: ${String(error)}`, "warning")
      return undefined
    }
  })
}
