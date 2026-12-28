import type { FakeAccountsOptions } from "./fake-accounts.ts"
import type { ReplyPart } from "./fake-script.ts"

export type FakeRuntimeOptions = FakeAccountsOptions & {
  /** The reply to a Prompt nothing was scripted for. */
  reply?: (prompt: string) => ReplyPart[]
  /** Milliseconds between the words of a Message, so it visibly streams. */
  wordDelay?: number
}

/** How the Fake Runtime replies: as `options` say, or "Done." at once. */
export const replying = ({
  reply = () => ["Done."],
  wordDelay = 0,
}: FakeRuntimeOptions) => ({ reply, wordDelay })
