// Whether the Host sandboxes its Agents, decided once at start (adr/0017):
// WORKBENCH_SANDBOX, and whether the pinned nono can run here. The same
// Policy is listed with each Session and given to nono for its Agent.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs"
import { dirname, isAbsolute, join, resolve } from "node:path"

import type { AgentRuntime } from "@workbench/agent-runtime"
import type { SandboxSite, SessionSandbox } from "@workbench/host-api"
import {
  createNonoRunner,
  nonoCannotRun,
  pinnedNono,
  sweepNono,
  type NonoPolicy,
} from "@workbench/processes-nono"
import {
  INSTRUCTION_FILES,
  projectPolicy,
  toolCacheEnv,
  toolCaches,
  type ProcessRunner,
  type ProjectFacts,
  type ProjectPolicy,
} from "@workbench/sandbox"

export type SandboxMode = "auto" | "nono" | "none"

/** What the Host decided at start. */
export type SandboxChoice = {
  mode: SandboxMode
  /** nono's path, if it can run here. */
  nono?: string
  /** Why it can't, if it can't. */
  cannot?: string
}

/** WORKBENCH_SANDBOX, and whether the pinned nono runs on this Host. */
export async function sandboxFrom(
  env: NodeJS.ProcessEnv,
  stateDir: string
): Promise<SandboxChoice> {
  const mode = env.WORKBENCH_SANDBOX ?? "auto"
  if (mode !== "auto" && mode !== "nono" && mode !== "none")
    throw new Error("WORKBENCH_SANDBOX must be 'auto', 'nono' or 'none'")
  if (mode === "none") return { mode }
  const nono = pinnedNono(env)
  sweepNono(stateDir)
  const cannot = await nonoCannotRun(nono, stateDir)
  return cannot ? { mode, cannot } : { mode, nono }
}

export type HostSandbox = ReturnType<typeof hostSandbox>

export function hostSandbox(
  { mode, nono, cannot }: SandboxChoice,
  { stateDir, home }: { stateDir: string; home: string }
) {
  const sandboxed = mode !== "none" && nono !== undefined
  const refusal =
    mode === "nono" && !sandboxed
      ? `The sandbox can't run here, and this Host requires it: ${cannot ?? "nono isn't installed."}`
      : undefined
  const unsandboxed: SessionSandbox = {
    state: "unsandboxed",
    reason:
      mode === "none"
        ? "The sandbox is off on this Host (WORKBENCH_SANDBOX=none)."
        : (cannot ?? "nono can't run on this Host."),
  }
  /** What each folder's Policy is drawn from, as an Agent there last started. */
  const facts = new Map<string, ProjectFacts>()
  const caches = () =>
    toolCaches({ home, platform: process.platform, env: process.env })
      .filter((path) => existsSync(path))
      .map((path) => realpathSync.native(path))
  const factsFor = (folder: string, fresh: boolean) => {
    const known = facts.get(folder)
    if (known && !fresh) return known
    const found = { ...factsOf(folder), caches: caches() }
    facts.set(folder, found)
    return found
  }
  const policyOf = (
    folder: string,
    sites: readonly SandboxSite[] = [],
    fresh = false
  ) => projectPolicy({ ...factsFor(folder, fresh), sites })

  return {
    /** Why no Agent may start, if none may. */
    refusal,
    /**
     * How a Session's Agent in `folder` is sandboxed, reaching the Sites
     * it was started for.
     */
    of(folder: string, sites?: readonly SandboxSite[]): SessionSandbox {
      if (!sandboxed) return unsandboxed
      return policyOf(folder, sites)
    },
    /**
     * The Host's one Process Runner: the Agent's starts go through nono
     * with their folder's Policy, and every other start goes to `plain`.
     */
    runner(plain: ProcessRunner): ProcessRunner {
      if (!sandboxed) return plain
      let under: ReturnType<typeof createNonoRunner> | undefined
      return {
        ...plain,
        start(start) {
          if (start.purpose !== "agent") return plain.start(start)
          under ??= createNonoRunner({
            nono,
            stateDir,
            home,
            policyFor: ({ cwd, reaches }) =>
              nonoPolicy(policyOf(cwd, reaches, true)),
          })
          return under.start(start)
        },
      }
    },
    /** `runtime`, refusing to start an Agent if the Host refuses to. */
    guard<T extends AgentRuntime>(runtime: T): T {
      if (!refusal) return runtime
      const refuses = new Set(["open", "resume", "fork", "clone"])
      return new Proxy(runtime, {
        get(target, key, receiver) {
          if (typeof key === "string" && refuses.has(key))
            return () => Promise.reject(new Error(refusal))
          const value = Reflect.get(target, key, receiver) as unknown
          return typeof value === "function" ? value.bind(target) : value
        },
      })
    },
  }
}

/**
 * The Policy as nono is given it: its paths, each Site elsewhere as a
 * host for its proxy, and each on this machine as a port it opens. A Site
 * reached with a stand-in is reached through its Credential's route
 * instead (adr/0018), unless another Site names the same host without one.
 */
export function nonoPolicy(policy: ProjectPolicy): NonoPolicy {
  const here = (site: SandboxSite) =>
    site.host === "localhost" && site.port !== undefined
  const proxied = policy.reaches.filter((s) => !here(s) && !s.standIn)
  return {
    changes: policy.changes.map((grant) => grant.path),
    readOnly: policy.protects,
    reads: policy.reads.map((grant) => grant.path),
    network: {
      hosts: [...new Set(proxied.map((s) => s.host))],
      ports: [...new Set(policy.reaches.filter(here).map((s) => s.port!))],
    },
    env: toolCacheEnv(process.platform),
  }
}

/** What the Policy for `folder` is drawn from, as the disk has it now. */
function factsOf(folder: string) {
  const carvesOut = process.platform === "darwin"
  // A folder gone since its Session opened grants only itself.
  if (!existsSync(folder)) return { folder, instructions: [], carvesOut }
  const real = realpathSync.native(folder)
  return {
    folder: real,
    commonDir: commonDirOf(real),
    instructions: instructionsAbove(real),
    carvesOut,
  }
}

/** The git common folder of the repository `folder` is in, if any. */
function commonDirOf(folder: string): string | undefined {
  for (let at = folder; ; at = dirname(at)) {
    const dotGit = join(at, ".git")
    if (existsSync(dotGit)) {
      if (statSync(dotGit).isDirectory()) return dotGit
      // A linked Worktree's .git names its own git folder, which names
      // the common one.
      const gitdir = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf8"))?.[1]
      if (!gitdir) return undefined
      const own = resolve(at, gitdir.trim())
      const common = join(own, "commondir")
      const shared = existsSync(common)
        ? resolve(own, readFileSync(common, "utf8").trim())
        : own
      return existsSync(shared) ? realpathSync.native(shared) : undefined
    }
    if (dirname(at) === at) return undefined
  }
}

/** Each instructions file in a folder above `folder`, real and once. */
function instructionsAbove(folder: string) {
  const found = new Set<string>()
  for (let at = dirname(folder); ; at = dirname(at)) {
    for (const name of INSTRUCTION_FILES) {
      const path = join(at, name)
      if (existsSync(path) && statSync(path).isFile())
        found.add(realpathSync.native(path))
    }
    if (dirname(at) === at || !isAbsolute(at)) break
  }
  return [...found]
}
