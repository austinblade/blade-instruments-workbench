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
  brief: z.string(),
  at: z.number(),
  report: z
    .object({
      excerpt: z.string(),
      partial: Partial.optional(),
      at: z.number(),
    })
    .optional(),
})
export type SubagentSummary = z.infer<typeof SubagentSummary>
