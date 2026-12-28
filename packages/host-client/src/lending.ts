import type {
  BrowserAnswer,
  BrowserAsk,
  BrowserReading,
  HostMessage,
} from "@workbench/host-api"

export type { BrowserAsk, BrowserReading }

/**
 * Does what the Host asks of a Session's Page, and says how the Page is
 * then. It throws why it couldn't, and gives up when `signal` aborts.
 */
export type LentBrowser = (
  sessionId: string,
  ask: BrowserAsk,
  signal: AbortSignal
) => Promise<BrowserReading>

/** What lending needs of the Client: the two commands it sends. */
type Sends = {
  request(
    command:
      | { type: "lend_browser" }
      | { type: "answer_browser"; askId: string; answer: BrowserAnswer }
  ): Promise<unknown>
}

/** A Browser lent to the Host (adr/0015), and lent again on reconnecting. */
export class Lending {
  private readonly asks = new Map<string, AbortController>()
  private readonly client: Sends
  private readonly browser: LentBrowser

  constructor(client: Sends, browser: LentBrowser) {
    this.client = client
    this.browser = browser
  }

  lend() {
    return this.client.request({ type: "lend_browser" })
  }

  /** The link went: no one waits for what was asked over it. */
  lost() {
    for (const ask of this.asks.values()) ask.abort()
    this.asks.clear()
  }

  receive(
    message: Extract<HostMessage, { type: "browser_ask" | "browser_cancel" }>
  ) {
    if (message.type === "browser_cancel")
      return this.asks.get(message.askId)?.abort()
    void this.answer(message.askId, message.sessionId, message.ask)
  }

  private async answer(askId: string, sessionId: string, ask: BrowserAsk) {
    const going = new AbortController()
    this.asks.set(askId, going)
    const answer: BrowserAnswer = await this.browser(
      sessionId,
      ask,
      going.signal
    ).then(
      (reading) => ({ reading }),
      (failed: Error) => ({ error: failed.message })
    )
    this.asks.delete(askId)
    if (going.signal.aborted) return
    await this.client
      .request({ type: "answer_browser", askId, answer })
      .catch(() => {})
  }
}
