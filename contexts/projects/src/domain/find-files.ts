/*
 * Finding a Project File by name (CONTEXT.md), as `@` does in the
 * Composer: the best few of every file in a Project, for what was typed.
 */

/** The most Project Files a search finds. */
export const MOST_FOUND = 20

/**
 * How well `path` answers `query`, best first: its file's name starts with
 * it, its file's name holds it, or its whole path does. Undefined if none.
 */
function tier(path: string, query: string) {
  const lower = path.toLowerCase()
  const name = lower.slice(lower.lastIndexOf("/") + 1)
  if (name.startsWith(query)) return 0
  if (name.includes(query)) return 1
  if (lower.includes(query)) return 2
  return undefined
}

/** Shorter paths first, then alphabetical. */
function byLength(a: string, b: string) {
  if (a.length !== b.length) return a.length - b.length
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * The Project Files among `paths` that best match `query`, at most
 * `MOST_FOUND`, best first; ties go to the shorter path, then
 * alphabetical. Case doesn't matter. An empty query finds the shortest.
 */
export function rankFiles(paths: readonly string[], query: string) {
  const wanted = query.trim().toLowerCase()
  const ranked: { path: string; tier: number }[] = []
  for (const path of paths) {
    const found = tier(path, wanted)
    if (found !== undefined) ranked.push({ path, tier: found })
  }
  return ranked
    .sort((a, b) => a.tier - b.tier || byLength(a.path, b.path))
    .slice(0, MOST_FOUND)
    .map(({ path }) => path)
}
