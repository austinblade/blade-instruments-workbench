import type { ConversationItem, ToolCallItem } from "@workbench/host-api"

/*
 * How the Transcript groups what the Agent did. Reading, searching and
 * running in a row fold into one Run of Tool Calls, a line that counts
 * them; a change to a file, anything the Agent says, and a Tool Call on
 * its own stand by themselves. A call still going shows under its Run,
 * not counted yet.
 */

/** One thing the Transcript shows: an item, or a Run of Tool Calls. */
export type Block =
  | { kind: "item"; item: ConversationItem; index: number }
  | { kind: "run"; calls: ToolCallItem[]; going: ToolCallItem[]; index: number }

/** The kinds of Tool Call that fold into a Run. */
const FOLDS = new Set<ToolCallItem["tool"]>(["read", "search", "command"])

const folds = (item: ConversationItem): item is ToolCallItem =>
  item.kind === "tool_call" && FOLDS.has(item.tool)

/** `items` as the Transcript shows them. */
export function blocksOf(items: ConversationItem[]): Block[] {
  const blocks: Block[] = []
  let row: { item: ToolCallItem; index: number }[] = []
  const flush = () => {
    const done = row.filter(({ item }) => item.state !== "running")
    if (done.length > 1)
      blocks.push({
        kind: "run",
        calls: done.map(({ item }) => item),
        going: row.flatMap(({ item }) =>
          item.state === "running" ? [item] : []
        ),
        index: row.at(-1)!.index,
      })
    else
      for (const { item, index } of row)
        blocks.push({ kind: "item", item, index })
    row = []
  }
  items.forEach((item, index) => {
    if (folds(item)) return void row.push({ item, index })
    flush()
    blocks.push({ kind: "item", item, index })
  })
  flush()
  return blocks
}

/** What a Run says of its Tool Calls: "Read 3 files · ran 1 search". */
export function captionOf(calls: ToolCallItem[]) {
  const count = (tool: ToolCallItem["tool"]) =>
    calls.filter((call) => call.tool === tool).length
  const parts = [
    counted(count("read"), "read", "file"),
    counted(count("search"), "ran", "search", "searches"),
    counted(count("command"), "ran", "command"),
  ].filter((part) => part !== undefined)
  const caption = parts.join(" · ")
  return caption.charAt(0).toUpperCase() + caption.slice(1)
}

/** How many of a Run's Tool Calls failed. */
export const failedIn = (calls: ToolCallItem[]) =>
  calls.filter((call) => call.state === "failed").length

function counted(n: number, verb: string, one: string, many = `${one}s`) {
  return n === 0 ? undefined : `${verb} ${n} ${n === 1 ? one : many}`
}
