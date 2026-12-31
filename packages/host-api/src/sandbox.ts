import { z } from "zod"

/*
 * Whether a Session's Agent is sandboxed, and what its Sandbox Policy
 * lets it touch (adr/0017): what the Sandbox View shows, and what the
 * Host gives nono for the Agent.
 */

/** One path the Policy grants, and why: the Session's folder, its repository's git, its tools' caches, or the instructions above it. */
export const SandboxGrant = z.object({
  path: z.string(),
  why: z.enum(["folder", "repository", "caches", "instructions"]),
})
export type SandboxGrant = z.infer<typeof SandboxGrant>

/**
 * A Site (CONTEXT.md): a host the Agent may reach, its port when it is on
 * this machine, and whom it is for: a model provider, the local model, npm
 * or GitHub. `standIn` when the Agent reaches it holding a Stand-in
 * Credential, and the sandbox sends the Host's key in its place
 * (adr/0018).
 */
export const SandboxSite = z.object({
  host: z.string(),
  port: z.number().int().positive().optional(),
  for: z.string(),
  standIn: z.literal(true).optional(),
})
export type SandboxSite = z.infer<typeof SandboxSite>

export const SessionSandbox = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("sandboxed"),
    /** What the Agent may read and change. */
    changes: z.array(SandboxGrant),
    /** Paths inside what it changes that it may only read: its git config and hooks. */
    protects: z.array(z.string()),
    /** What it may only read. */
    reads: z.array(SandboxGrant),
    /** The Sites it may reach, and nothing else. */
    reaches: z.array(SandboxSite),
  }),
  z.object({
    state: z.literal("unsandboxed"),
    /** Why, in words a person can act on. */
    reason: z.string(),
  }),
])
export type SessionSandbox = z.infer<typeof SessionSandbox>
