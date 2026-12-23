import type { Event, Partial } from "@workbench/host-api"

type Settled = Extract<Event, { type: "run_settled" }>

/** What a Subagent hands back once its first Run, on its Brief, settles. */
export type Report = {
  /** Its last Message in that Run, as far as it got. */
  text: string
  /** Why it is partial, if its Run didn't finish on its own. */
  partial?: Partial
  /** When the Run settled, if the Host's clock said. */
  at?: number
}

/** Why a Run that settled like `settled` leaves its Report partial. */
export const partialOf = (settled: Settled): Partial | undefined =>
  settled.interrupted
    ? "interrupted"
    : settled.outOfTime
      ? "out_of_time"
      : settled.stopped
        ? "stopped"
        : undefined

/**
 * The Report of a Session whose Events are `history`: the last Message of
 * its first Run, once that Run has settled; none before.
 */
export function reportOf(history: readonly Event[]): Report | undefined {
  const start = history.findIndex((event) => event.type === "prompted")
  if (start === -1) return undefined
  const messages = new Map<string, string>()
  for (const event of history.slice(start + 1)) {
    if (event.type === "message_text") {
      // The latest Message written is the last one, however it was spread.
      const text = messages.get(event.messageId) ?? ""
      messages.delete(event.messageId)
      messages.set(event.messageId, text + event.text)
    }
    if (event.type === "run_settled") {
      const partial = partialOf(event)
      return {
        text: [...messages.values()].at(-1)?.trim() ?? "",
        ...(partial && { partial }),
        ...(event.at !== undefined && { at: event.at }),
      }
    }
  }
  return undefined
}
