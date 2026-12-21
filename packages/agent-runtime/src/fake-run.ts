import { askAndWait } from "./fake-ask.ts"
import type { Ask, Pause, ReplyPart, Run } from "./fake-script.ts"
import { useTool } from "./fake-tools.ts"
import { think, write, type Page } from "./fake-write.ts"
import type { PromptAttachment } from "./port.ts"

export type RunContext = {
  readonly run: Run
  readonly page: Page
  nextId(prefix: string): string
  onStep(): void
  onSteer(text: string, attachments: readonly PromptAttachment[]): void
  onAnswered(title: string, answer: string | undefined): void
  onSettled(): void
}

/** Drive one scripted Run to completion or Stop. */
export async function workRun(context: RunContext, pause: Pause) {
  const { run, page } = context
  let messages = 0
  let tools = 0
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
    if (typeof part === "string")
      await write(page, context.nextId(`m${++messages}`), part)
    else if ("think" in part) await think(page, context.nextId("k"), part.think)
    else if ("ask" in part) await askStep(context, part)
    else
      await useTool(
        run,
        context.nextId(`t${++tools}`),
        part,
        page.emit,
        page.delay
      )
    if (run.stopped) return
  }
  context.onSettled()
}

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
