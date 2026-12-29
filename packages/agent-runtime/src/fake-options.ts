import type { FakeAccountsOptions } from "./fake-accounts.ts"
import type { ReplyPart } from "./fake-script.ts"
import type { FakeSitesOptions } from "./fake-sites.ts"

export type FakeRuntimeOptions = FakeAccountsOptions &
  FakeSitesOptions & {
    /** The reply to a Prompt nothing was scripted for. */
    reply?: (prompt: string) => ReplyPart[]
    /** Milliseconds between the words of a Message, so it visibly streams. */
    wordDelay?: number
    /** Milliseconds a Compaction takes, so it visibly works. */
    compactionDelay?: number
  }

/**
 * How the Fake Runtime replies, and how long a Compaction takes: as
 * `options` say, or "Done." and no wait at all.
 */
export const replying = ({
  reply = () => ["Done."],
  wordDelay = 0,
  compactionDelay = 0,
}: FakeRuntimeOptions) => ({ reply, wordDelay, compactionDelay })
