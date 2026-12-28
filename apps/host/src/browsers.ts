import type { ExtensionHostContext } from "@workbench/extension-api"
import type { BrowserAnswer, Command, HostMessage } from "@workbench/host-api"

type BrowserCommand = Extract<
  Command,
  { type: "lend_browser" | "answer_browser" }
>

export type HostBrowsers = {
  /** What a Client says of its Browser. */
  run(
    command: BrowserCommand,
    client: { clientId: string; send(message: HostMessage): void }
  ): Promise<Record<string, never>>
  /** A Client disconnected, and its Browser with it. */
  gone(clientId: string): void
  browse: ExtensionHostContext["browse"]
}

type Waiting = {
  clientId: string
  answer(answer: BrowserAnswer): void
}

export const NEEDS_DESKTOP =
  "The Browser needs Workbench's Desktop app, and it isn't open."

/**
 * The Browsers this Host's Clients lend it (adr/0015): Desktop's, in
 * practice. An ask goes to the last one lent, and fails at once with none.
 */
export function createHostBrowsers(): HostBrowsers {
  const lent = new Map<string, (message: HostMessage) => void>()
  const asks = new Map<string, Waiting>()
  let ids = 0

  return {
    async run(command, { clientId, send }) {
      if (command.type === "lend_browser") {
        lent.delete(clientId)
        lent.set(clientId, send)
        return {}
      }
      const ask = asks.get(command.askId)
      if (ask?.clientId === clientId) ask.answer(command.answer)
      return {}
    },

    gone(clientId) {
      lent.delete(clientId)
      for (const ask of [...asks.values()])
        if (ask.clientId === clientId)
          ask.answer({ error: "Desktop closed before the Browser finished." })
    },

    browse(sessionId, ask, signal) {
      const lender = [...lent].at(-1)
      if (!lender) return Promise.reject(new Error(NEEDS_DESKTOP))
      if (signal?.aborted) return Promise.reject(new Error("Stopped."))
      const [clientId, send] = lender
      const askId = `ask-${++ids}`
      return new Promise((done, failed) => {
        const settle = () => {
          asks.delete(askId)
          signal?.removeEventListener("abort", cancel)
        }
        const cancel = () => {
          settle()
          send({ type: "browser_cancel", askId })
          failed(new Error("Stopped."))
        }
        asks.set(askId, {
          clientId,
          answer(answer) {
            settle()
            if ("error" in answer) failed(new Error(answer.error))
            else done(answer.reading)
          },
        })
        signal?.addEventListener("abort", cancel)
        send({ type: "browser_ask", askId, sessionId, ask })
      })
    },
  }
}
