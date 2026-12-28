import { z } from "zod"

/*
 * Whether a Session's Agent is sandboxed, and what its Sandbox Policy
 * lets it touch (adr/0016): what the Sandbox View shows, and what the
 * Host gives nono for the Agent.
 */

/** One path the Policy grants, and why: the Session's folder, its repository's git, its tools' caches, or the instructions above it. */
export const SandboxGrant = z.object({
  path: z.string(),
  why: z.enum(["folder", "repository", "caches", "instructions"]),
})
export type SandboxGrant = z.infer<typeof SandboxGrant>

export const SessionSandbox = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("sandboxed"),
    /** What the Agent may read and change. */
    changes: z.array(SandboxGrant),
    /** Paths inside what it changes that it may only read: its git config and hooks. */
    protects: z.array(z.string()),
    /** What it may only read. */
    reads: z.array(SandboxGrant),
    /** Where it may connect: the whole network, for now. */
    reaches: z.literal("network"),
  }),
  z.object({
    state: z.literal("unsandboxed"),
    /** Why, in words a person can act on. */
    reason: z.string(),
  }),
])
export type SessionSandbox = z.infer<typeof SessionSandbox>
