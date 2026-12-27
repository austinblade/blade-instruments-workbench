import type {
  ExtensionAPI,
  ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent"
import {
  buildSessionContext,
  convertToLlm,
} from "@earendil-works/pi-coding-agent"

/*
 * The private extension that guesses a person's next Prompt (a Suggested
 * Prompt) for the Workbench. pi's RPC has no operation for a model call
 * beside the conversation, so the adapter runs this command in the child,
 * and the guess comes back as a status, never as an entry: the session
 * file and the Agent's memory never hold it. pi runs a command beside a
 * prompt rather than before it, so a guess never holds up a Prompt; the
 * Run that Prompt starts aborts it.
 *
 * The call goes to the session's own model, with its own system prompt,
 * tools and messages, and one more message asking for the guess: the
 * prefix the Run just sent, so a provider that caches prompts reads it
 * rather than paying for it again. Thinking is left off. It isn't sent
 * under the session's id, which a provider may take to mean more: the
 * Claude bridge would resume the conversation it names, guess and all.
 * Prompt caches match on content, so the prefix is still read from cache.
 */

export const SUGGEST_COMMAND = "workbench-suggest-prompt"
export const SUGGESTED_STATUS = "workbench-suggested-prompt"

/** A guess that hasn't come by now would come after the person started typing. */
const TIMEOUT_MS = 20_000

/**
 * Room for a model that can't turn its thinking off to think, then answer.
 * The answer is a dozen words; the rest is paid for only if used.
 */
const MAX_TOKENS = 1024

/** Longer than any guess worth showing: a reply past it isn't a guess. */
const MAX_CHARS = 120

const INSTRUCTION = `[NEXT MESSAGE] Stop being the assistant for a moment. Predict the user's next message in this conversation — what they would type into the prompt box now, in their own voice.

Aim for the message they would recognise as "I was just about to type that", not the one you think they should send:
- after code was written: "run the tests", "try it", "commit this"
- after a question to them: the answer they are most likely to give, e.g. "yes", "go with the second"
- after a plan: "go ahead", "do it"

Rules:
- 2 to 12 words, one line, in the user's register (their casing, their brevity).
- No question to the assistant you could not predict, no evaluation ("looks good!"), no new idea the conversation has not raised, nothing in the assistant's voice.
- If the last reply ended in an error, or the next step is not clear, or the topic is sensitive, reply with nothing.

Reply with the message alone — no quotes, no preamble — or with nothing at all.`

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

/** The model's reply made into one line, or nothing. */
export function guessOf(reply: string): string | undefined {
  const line = reply
    .trim()
    .split("\n")[0]
    ?.trim()
    .replace(/^["'`“]+|["'`”]+$/g, "")
    .trim()
  if (!line || line.length > MAX_CHARS) return undefined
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

/** The guess, if the model makes one; nothing it can't make is an error. */
async function guess(
  pi: ExtensionAPI,
  ctx: ExtensionCommandContext,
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
  const ask = {
    role: "user" as const,
    content: [{ type: "text" as const, text: INSTRUCTION }],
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
        messages: [...convertToLlm(messages), ask],
      },
      {
        maxTokens: MAX_TOKENS,
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      }
    )
    .result()
  if (signal.aborted || reply.stopReason === "error") return undefined
  if (reply.stopReason === "aborted") return undefined
  return guessOf(textOf(reply))
}

export default function (pi: ExtensionAPI) {
  /** The guess being made, which the next Run's start aborts. */
  let making: AbortController | undefined
  pi.on("agent_start", async () => {
    making?.abort()
  })
  pi.registerCommand(SUGGEST_COMMAND, {
    description: "Guess the person's next Prompt, for the Workbench",
    async handler(_args, ctx) {
      making?.abort()
      const mine = (making = new AbortController())
      let made: string | undefined
      try {
        made = await guess(pi, ctx, mine.signal)
      } catch {
        made = undefined
      } finally {
        if (making === mine) making = undefined
      }
      // Always said, so the adapter hears that there is no guess, too.
      ctx.ui.setStatus(SUGGESTED_STATUS, mine.signal.aborted ? undefined : made)
    },
  })
}
