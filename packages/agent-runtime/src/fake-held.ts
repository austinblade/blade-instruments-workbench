import type { ReplyPart, Run } from "./fake-script.ts"

/**
 * The Runs a test holds (fake-script.ts's `pause` and `holds`): it lets
 * them go on, prints to the tool one holds in, and asks whether any waits.
 */
export function holding(sessions: () => Iterable<{ id: string; run?: Run }>) {
  return {
    /**
     * The Agent goes on from where it is waiting, in every Session, or only
     * in `sessionId`'s; with `then` as the rest of its reply, if given.
     */
    letReply(then?: ReplyPart[], sessionId?: string) {
      for (const { id, run } of sessions()) {
        const release = run?.release
        if ((sessionId && id !== sessionId) || !release) continue
        run.release = undefined
        if (then) run.rest = [...then]
        release()
      }
    },
    /** The tool an Agent holds in, in any Session, prints `line`. */
    print(line: string) {
      for (const { run } of sessions()) run?.print?.(line)
    },
    /** Whether an Agent is waiting to be let reply. */
    waiting: () => [...sessions()].some(({ run }) => run?.release),
  }
}
