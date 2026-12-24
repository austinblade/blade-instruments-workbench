import { askAndWait } from "./fake-ask.ts"
import type { Ask, Context, Pause, ReplyPart, Run } from "./fake-script.ts"
import { useTool } from "./fake-tools.ts"
import { think, write, type Page } from "./fake-write.ts"
import type { PromptAttachment, RuntimeAgent } from "./port.ts"
import type { ToolKind } from "@workbench/host-api"

export type RunContext = {
  readonly run: Run
  readonly page: Page
  /** Whether the Agent may make a Tool Call of `kind`. */
  allows(kind: ToolKind): boolean
  nextId(prefix: string): string
  onStep(): void
  /** A turn ended: the Agent may compact before its next model request. */
  afterTurn(): Promise<void>
  /** A turn filled the context to `part.context` tokens. */
  onContext(part: Context): void
  /** The Model refused a request for too long a context: whether to retry. */
  onTooLong(): Promise<boolean>
  onSteer(text: string, attachments: readonly PromptAttachment[]): void
  onAnswered(title: string, answer: string | undefined): void
  onSettled(): void
}

/** Drive one scripted Run to completion or Stop. */
export async function workRun(context: RunContext, pause: Pause) {
  const { run } = context
  const count = { messages: 0, tools: 0 }
  for (let first = true; ; first = false) {
    const waits = first ? pause === "before" : pause === "between"
    if (waits && (first || run.rest.length > 0))
      await new Promise<void>((release) => (run.release = release))
    if (run.stopped) return
    for (const { text, attachments } of run.steers.splice(0))
      context.onSteer(text, attachments)
    context.onStep()
    const part = run.rest.shift()
    if (part === undefined) break
    if (!(await take(context, part, count))) break
    if (run.stopped) return
    await context.afterTurn()
    if (run.stopped) return
  }
  context.onSettled()
}

/** The Agent takes one part of its reply; false if its Run ends there. */
async function take(
  context: RunContext,
  part: ReplyPart,
  count: { messages: number; tools: number }
) {
  const { run, page } = context
  if (typeof part === "string")
    await write(page, context.nextId(`m${++count.messages}`), part)
  else if ("think" in part) await think(page, context.nextId("k"), part.think)
  else if ("ask" in part) await askStep(context, part)
  else if ("context" in part) context.onContext(part)
  else if ("tooLong" in part) {
    if (!(await context.onTooLong())) {
      await write(page, context.nextId("m"), TOO_LONG)
      return false
    }
    context.onStep()
  } else
    await useTool(
      run,
      context.nextId(`t${++count.tools}`),
      part,
      page.emit,
      page.delay,
      context.allows(part.kind ?? "other")
    )
  return true
}

const TOO_LONG = "The context is too long for the Model."

async function askStep(
  context: RunContext,
  { ask, then }: Extract<ReplyPart, { ask: Ask }>
) {
  const answer = await askAndWait(
    context.run,
    context.nextId("q"),
    ask,
    context.page.emit
  )
  context.run.asking = undefined
  context.onAnswered(ask.title, answer)
  if (then && !context.run.stopped) context.run.rest.unshift(...then(answer))
}

/**
 * Whether `agent` may make a Tool Call of `kind`: any, unless it names the
 * Tool Kinds its tools may be (port.ts, RuntimeAgent).
 */
export function allows(agent: RuntimeAgent | undefined, kind: ToolKind) {
  return !agent?.tools || agent.tools.includes(kind)
}
