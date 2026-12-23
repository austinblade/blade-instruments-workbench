import { z } from "zod"

import { ToolKind } from "./events.ts"
import { ThinkingLevel } from "./models.ts"

/*
 * Named Agents (contexts/projects/CONTEXT.md): Agents written down as a
 * folder with an AGENT.md, to start a Session as or to delegate to. The
 * Host has its own, and a Project can bring its own.
 */

/** Where a Named Agent comes from: the Host's agents folder, or the Project's. */
export const AgentSource = z.enum(["host", "project"])
export type AgentSource = z.infer<typeof AgentSource>

/** What a Named Agent is offered for: to start a Session as, to delegate to, or both. */
export const AgentOffer = z.enum(["start", "delegate", "both"])
export type AgentOffer = z.infer<typeof AgentOffer>

/**
 * How a Named Agent runs, as its AGENT.md says: a Model by provider and id,
 * a Thinking Level, the only Tool Kinds its tools may be, and its time limit
 * in seconds. Each is absent if it says none.
 */
const Running = {
  model: z
    .object({ providerId: z.string().min(1), modelId: z.string().min(1) })
    .optional(),
  thinking: ThinkingLevel.optional(),
  tools: z.array(ToolKind).optional(),
  timeLimit: z.number().int().positive().optional(),
}

/** A Named Agent a Session or a Project offers. */
export const NamedAgent = z.object({
  name: z.string().min(1),
  description: z.string(),
  from: AgentSource,
  offered: AgentOffer,
  ...Running,
})
export type NamedAgent = z.infer<typeof NamedAgent>

/**
 * Why a Named Agent in an agents folder isn't offered: it has no
 * description, a key a Named Agent doesn't have, or a value its key
 * can't take.
 */
export const AgentProblem = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("no_description") }),
  z.object({ kind: z.literal("unknown_key"), key: z.string() }),
  z.object({ kind: z.literal("bad_value"), key: z.string() }),
])
export type AgentProblem = z.infer<typeof AgentProblem>

/** A Named Agent in the Host's agents folder, offered unless it has a `problem`. */
export const FolderAgent = z.object({
  name: z.string().min(1),
  description: z.string(),
  offered: AgentOffer,
  ...Running,
  problem: AgentProblem.optional(),
})
export type FolderAgent = z.infer<typeof FolderAgent>
