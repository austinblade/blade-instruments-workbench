import type {
  ExtensionAPI,
  ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent"
import {
  buildSessionContext,
  convertToLlm,
} from "@earendil-works/pi-coding-agent"

/*
 * What the private extensions that ask a Session's model something beside
 * its conversation share (suggested-prompt.ts, session-title.ts). pi's RPC
 * has no operation for such a call, so the adapter runs a command in the
 * child, and the reply comes back as a status, never as an entry: the
 * session file and the Agent's memory never hold it. pi runs a command
 * beside a prompt rather than before it, so it never holds up a Prompt; the
 * Run that Prompt starts aborts it.
 *
 * The call goes to the session's own model, with its own system prompt,
 * tools and messages, and one more message asking: the prefix the Run just
 * sent, so a provider that caches prompts reads it rather than paying for
 * it again. Thinking is left off. It isn't sent under the session's id,
 * which a provider may take to mean more: the Claude bridge would resume
 * the conversation it names, question and all. Prompt caches match on
 * content, so the prefix is still read from cache.
 */

/** How the adapter runs an aside, and hears its reply. */
export type AsideNames = { command: string; status: string }

/** Something to ask the model beside the conversation. */
export type Aside = AsideNames & {
  description: string
  instruction: string
  /** What the model's reply says, or nothing if it isn't an answer. */
  read(reply: string): string | undefined
}

/** A reply that hasn't come by now would come too late to be of use. */
const TIMEOUT_MS = 20_000

/**
 * Room for a model that can't turn its thinking off to think, then answer.
 * The answer is a dozen words; the rest is paid for only if used.
 */
const MAX_TOKENS = 1024

type Part = { type: string; text?: string }
type Said = { role?: string; content?: unknown; stopReason?: string }

/** A message's text, its text parts joined. */
const textOf = ({ content }: Said) =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? (content as Part[])
          .filter((part) => part.type === "text")
          .map((part) => part.text ?? "")
          .join("")
      : ""

/**
 * The first line of a model's reply without its quotes, or nothing if it
 * is empty, says there is nothing, or is longer than `maxChars`.
 */
export function lineOf(reply: string, maxChars: number): string | undefined {
  const line = reply
    .trim()
    .split("\n")[0]
    ?.trim()
    .replace(/^["'`“]+|["'`”]+$/g, "")
    .trim()
  if (!line || line.length > maxChars) return undefined
  if (/^(nothing|none|n\/a)\.?$/i.test(line)) return undefined
  return line
}

/** Whether the conversation's last reply ended without failing. */
export function endedWell(messages: readonly Said[]) {
  const last = messages.findLast((m) => m.role === "assistant")
  return (
    last !== undefined && !["error", "aborted"].includes(last.stopReason ?? "")
  )
}

/** The model's answer, if it has one; having none is not an error. */
async function ask(
  pi: ExtensionAPI,
  ctx: ExtensionCommandContext,
  { instruction, read }: Aside,
  signal: AbortSignal
) {
  const model = ctx.model
  if (!ctx.isIdle() || ctx.hasPendingMessages()) return undefined
  if (!model || !ctx.modelRegistry.hasConfiguredAuth(model)) return undefined
  const session = ctx.sessionManager
  const { messages } = buildSessionContext(
    session.getEntries(),
    session.getLeafId()
  )
  if (!endedWell(messages as Said[])) return undefined
  const active = new Set(pi.getActiveTools())
  const tools = pi
    .getAllTools()
    .filter((tool) => active.has(tool.name))
    .map(({ name, description, parameters }) => ({
      name,
      description,
      parameters,
    }))
  const question = {
    role: "user" as const,
    content: [{ type: "text" as const, text: instruction }],
    timestamp: Date.now(),
  }
  // `streamSimple` for its provider-neutral options: with no `reasoning`,
  // thinking is off on every provider.
  const reply = await ctx.modelRegistry
    .streamSimple(
      model,
      {
        systemPrompt: ctx.getSystemPrompt(),
        tools,
        messages: [...convertToLlm(messages), question],
      },
      {
        maxTokens: MAX_TOKENS,
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      }
    )
    .result()
  if (signal.aborted || reply.stopReason === "error") return undefined
  if (reply.stopReason === "aborted") return undefined
  return read(textOf(reply))
}

/** Register the command that asks `aside`, for the adapter to run. */
export function registerAside(pi: ExtensionAPI, aside: Aside) {
  /** The call being made, which the next Run's start aborts. */
  let making: AbortController | undefined
  pi.on("agent_start", async () => {
    making?.abort()
  })
  pi.registerCommand(aside.command, {
    description: aside.description,
    async handler(_args, ctx) {
      making?.abort()
      const mine = (making = new AbortController())
      let made: string | undefined
      try {
        made = await ask(pi, ctx, aside, mine.signal)
      } catch {
        made = undefined
      } finally {
        if (making === mine) making = undefined
      }
      // Always said, so the adapter hears that there is no answer, too.
      ctx.ui.setStatus(aside.status, mine.signal.aborted ? undefined : made)
    },
  })
}
