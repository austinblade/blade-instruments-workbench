import type { WebContents } from "electron"

/** What a Page asked with `alert`, `confirm` or `prompt`. */
type Asked = { messageText: string }
type Answer = (accepted: boolean, text: string) => void
type Listener = (asked: Asked, answer: Answer) => void

/**
 * Electron's own event for a Page's dialogs, which its native box answers.
 * It isn't public: DevTools can answer a dialog too, but the native box
 * still opens, and stays in front of the person. `@desktop` proves it, so
 * an Electron that changes it fails there.
 */
const EVENT = "-run-dialog"

/**
 * Answer a Page's dialogs with `answer`, or, where it says undefined, leave
 * them to the person, in Electron's native box.
 */
export function answerDialogs(
  contents: WebContents,
  answer: (message: string) => boolean | undefined
) {
  const events = contents as unknown as {
    listeners(event: string): Listener[]
    removeAllListeners(event: string): void
    on(event: string, listener: Listener): void
  }
  const native = events.listeners(EVENT)
  events.removeAllListeners(EVENT)
  events.on(EVENT, (asked, done) => {
    const accepted = answer(asked.messageText)
    if (accepted !== undefined) return done(accepted, "")
    for (const listener of native) listener.call(contents, asked, done)
  })
}
