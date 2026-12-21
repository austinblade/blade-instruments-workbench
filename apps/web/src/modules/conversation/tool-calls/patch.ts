/*
 * A change to a file, as the Host keeps it: a unified patch. Read here into
 * what the Diff View draws, one hunk at a time, since a patch knows only
 * the lines around what changed.
 */

/** One hunk: its lines before and after, and the numbers they start at. */
export type Hunk = {
  oldText: string
  newText: string
  startLine: { old: number; new: number }
  /** Unchanged lines between it and the hunk above, or the file's top. */
  unchanged: number
}

export type Patch = { hunks: Hunk[]; additions: number; deletions: number }

const HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

/** A unified patch's hunks, and how many lines it adds and removes. */
export function readPatch(patch: string): Patch {
  const hunks: Hunk[] = []
  let additions = 0
  let deletions = 0
  let old: string[] = []
  let added: string[] = []
  let below = 1
  const close = () => {
    const hunk = hunks.at(-1)
    if (!hunk) return
    hunk.oldText = old.join("\n")
    hunk.newText = added.join("\n")
  }
  for (const line of patch.split("\n")) {
    const header = HEADER.exec(line)
    if (header) {
      close()
      const [oldStart, oldLines = "1", newStart] = header.slice(1).map(Number)
      const start = Math.max(1, oldStart!)
      hunks.push({
        oldText: "",
        newText: "",
        startLine: { old: start, new: Math.max(1, newStart!) },
        unchanged: Number(oldLines) === 0 ? 0 : start - below,
      })
      below = start + Number(oldLines)
      old = []
      added = []
    } else if (hunks.length === 0) continue
    else if (line.startsWith("+")) {
      added.push(line.slice(1))
      additions++
    } else if (line.startsWith("-")) {
      old.push(line.slice(1))
      deletions++
    } else if (line.startsWith(" ") || line === "") {
      old.push(line.slice(1))
      added.push(line.slice(1))
    }
  }
  close()
  return { hunks, additions, deletions }
}
