import { z } from "zod"

import { Partial, SessionId } from "./events.ts"

/**
 * A Subagent as the Rail and the Canvas list it: the Session and the
 * Delegation it was started by, its Brief, when it opened, and its Report
 * once its first Run settled: the start of it, and why it is partial.
 */
export const SubagentSummary = z.object({
  delegatedBy: SessionId,
  delegationId: z.string(),
  /** Where it came in its Delegation, from 0; absent from older Sessions. */
  order: z.number().optional(),
  brief: z.string(),
  at: z.number(),
  report: z
    .object({
      excerpt: z.string(),
      partial: Partial.optional(),
      at: z.number(),
    })
    .optional(),
  /**
   * Whether its parent's Agent merged its Worktree: true if it had changes
   * to merge, false if it had none. Absent until then.
   */
  merged: z.boolean().optional(),
})
export type SubagentSummary = z.infer<typeof SubagentSummary>
