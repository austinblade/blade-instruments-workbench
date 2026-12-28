import type { BaseBranch } from "@workbench/host-api"

const DEFAULT_CANDIDATES = ["main", "master"] as const

export const ADJECTIVES = [
  "amber",
  "brisk",
  "calm",
  "cedar",
  "clear",
  "crisp",
  "flint",
  "fresh",
  "keen",
  "linen",
  "maple",
  "quiet",
  "slate",
  "swift",
  "warm",
  "wild",
] as const

export const NOUNS = [
  "brook",
  "cedar",
  "cliff",
  "cove",
  "field",
  "finch",
  "grove",
  "haven",
  "larch",
  "marsh",
  "pine",
  "ridge",
  "river",
  "spruce",
  "stone",
  "trail",
] as const

/**
 * Resolve a repository's Base Branch offline:
 * 1. A remembered override for this repository.
 * 2. The local remote default (`origin/HEAD`), if present.
 * 3. Local `main` or `master` if present.
 * 4. Otherwise unresolved.
 */
export function resolveBaseBranch(input: {
  remembered: string | null
  remoteDefault: string | null
  localBranches: readonly string[]
}): BaseBranch {
  if (input.remembered) {
    return { branch: input.remembered, source: "remembered" }
  }
  if (input.remoteDefault) {
    return { branch: input.remoteDefault, source: "remote" }
  }
  for (const candidate of DEFAULT_CANDIDATES) {
    if (input.localBranches.includes(candidate)) {
      return { branch: candidate, source: "local" }
    }
  }
  return { branch: null, source: "unresolved" }
}

/** Generate a short readable Worktree branch name like `wb/calm-ridge`. */
export function generateBranchName(
  taken: readonly string[] = [],
  random: () => number = Math.random
): string {
  const takenSet = new Set(taken)
  for (let attempt = 0; attempt < 32; attempt++) {
    const adj = ADJECTIVES[Math.floor(random() * ADJECTIVES.length)]
    const noun = NOUNS[Math.floor(random() * NOUNS.length)]
    const candidate = `wb/${adj}-${noun}`
    if (!takenSet.has(candidate)) return candidate
  }
  return `wb/work-${Math.floor(random() * 10000)}`
}
