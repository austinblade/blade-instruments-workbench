import type { FileChange, ToolKind } from "@workbench/agent-runtime"

/*
 * pi's built-in tools, in the workbench's words: what kind of Tool Call
 * each is, and what a Client can show of how one ended (the change it made
 * to a file, a command's exit code). A tool pi doesn't build in, from an
 * extension, is another kind.
 */

const KINDS: Record<string, ToolKind> = {
  read: "read",
  edit: "change",
  write: "change",
  bash: "command",
  grep: "search",
  find: "search",
  ls: "search",
}

/** What kind of Tool Call pi's tool `name` makes. */
export const kindOf = (name: string): ToolKind => KINDS[name] ?? "other"

/** pi's built-in tools that make a Tool Call of one of `kinds`. */
export const builtInsOf = (kinds: readonly ToolKind[]) =>
  Object.keys(KINDS).filter((name) => kinds.includes(KINDS[name]!))

type Values = Record<string, unknown>
const values = (value: unknown): Values =>
  value && typeof value === "object" ? (value as Values) : {}

/**
 * The change an edit or a write made, as a unified patch: an edit's from
 * pi's details; a write's as every line added, since pi doesn't say what
 * the file held before.
 */
export function changeOf(
  name: string,
  args: unknown,
  result: unknown
): FileChange | undefined {
  const { path, content } = values(args)
  if (typeof path !== "string") return undefined
  if (name === "edit") {
    const { patch } = values(values(result).details)
    return typeof patch === "string" ? { path, patch } : undefined
  }
  if (name === "write" && typeof content === "string")
    return { path, patch: written(content) }
  return undefined
}

/** A new file's patch: one hunk, every line of `content` added. */
function written(content: string) {
  const lines = content.split("\n")
  if (lines.at(-1) === "") lines.pop()
  if (lines.length === 0) return ""
  return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join(
    "\n"
  )
}

/** The code a command exited with, if pi says. */
export function exitCodeOf(result: unknown): number | undefined {
  const { exit_code } = values(values(result).structuredContent)
  return typeof exit_code === "number" ? exit_code : undefined
}
