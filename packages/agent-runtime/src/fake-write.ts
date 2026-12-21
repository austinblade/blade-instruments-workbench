import type { Run } from "./fake-script.ts"
import type { AgentEvent } from "./port.ts"

/*
 * How the Fake Runtime's Agent writes a Message or a thought: word by word,
 * `delay` ms apart, until its Run is stopped.
 */

/** Where the Agent writes, and the Run it writes in, if one is going. */
export type Page = {
  run(): Run | undefined
  emit(event: AgentEvent): void
  delay: number
}

export async function write(page: Page, messageId: string, text: string) {
  await stream(page, text, (word) => ({
    type: "message_text",
    messageId,
    text: word,
  }))
}

export async function think(page: Page, thinkingId: string, text: string) {
  await stream(page, text, (word) => ({
    type: "thinking_text",
    thinkingId,
    text: word,
  }))
  if (!page.run()?.stopped) page.emit({ type: "thinking_ended", thinkingId })
}

/** `text` word by word, as `event` says each, until a Stop. */
async function stream(
  page: Page,
  text: string,
  event: (word: string) => AgentEvent
) {
  for (const word of text.match(/\S+\s*/g) ?? [text]) {
    await sleep(page.delay)
    if (page.run()?.stopped) return
    page.emit(event(word))
  }
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
