import { ADJECTIVES, NOUNS } from "./base-branch.ts"

const PREFIX = "wb/"
/** Long enough to tell work apart, short enough for the Rail. */
const MAX_LENGTH = 40
/** Words that tell no branch from another. */
const FILLER = new Set(
  "a an and as at by for from in into of on or the to with".split(" ")
)

/** Whether `branch` is a name `generateBranchName` makes, not a person's. */
export function isGeneratedBranchName(branch: string): boolean {
  if (!branch.startsWith(PREFIX)) return false
  const [first, second, ...more] = branch.slice(PREFIX.length).split("-")
  if (!first || !second || more.length) return false
  if (first === "work") return /^\d+$/.test(second)
  return (
    (ADJECTIVES as readonly string[]).includes(first) &&
    (NOUNS as readonly string[]).includes(second)
  )
}

/**
 * A Worktree branch name for work called `name`, such as
 * `wb/export-json` for "Export as JSON", numbered if it is `taken`; or null
 * if `name` has nothing a branch name can hold.
 */
export function branchNameFor(
  name: string,
  taken: readonly string[]
): string | null {
  const words = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !FILLER.has(word))
  let slug = ""
  for (const word of words) {
    const longer = slug ? `${slug}-${word}` : word.slice(0, MAX_LENGTH)
    if (longer.length > MAX_LENGTH) break
    slug = longer
  }
  if (!slug) return null
  // Where file names ignore case, so do branches.
  const used = new Set(taken.map((branch) => branch.toLowerCase()))
  let branch = `${PREFIX}${slug}`
  for (let n = 2; used.has(branch); n++) branch = `${PREFIX}${slug}-${n}`
  return branch
}
