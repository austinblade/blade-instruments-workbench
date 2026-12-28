/*
 * Reaching a Session's Composer from beside it: an Extension's View puts
 * files in it, or stops the Run as its Stop button does, so what was
 * waiting comes back to it.
 */
export type ReachedComposer = {
  attach(files: File[]): void
  stop(): Promise<void> | void
}

const composers = new Map<string, ReachedComposer>()

/** `composer` is `sessionId`'s on screen, until the function returned is called. */
export function offerComposer(sessionId: string, composer: ReachedComposer) {
  composers.set(sessionId, composer)
  return () => {
    if (composers.get(sessionId) === composer) composers.delete(sessionId)
  }
}

/** The Composer of `sessionId`, if it is on screen. */
export const reachComposer = (sessionId: string) => composers.get(sessionId)
