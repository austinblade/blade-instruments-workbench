import type { ToolCallItem } from "@workbench/host-api"
import { useLayoutEffect, useRef } from "react"

import { DiffView, DiffViewContent } from "@/components/ui/diff-view"
import { languageFromPath } from "@/lib/highlight"
import { cn } from "@/lib/utils"

import { Code } from "../code-block"
import { readPatch } from "./patch"

/**
 * What a Tool Call did, by what kind of tool it is: a change as its diff, a
 * read as the file it read, highlighted, and anything else as its output.
 * A command's output follows its newest line while it runs.
 */
export function ToolCallBody({ call }: { call: ToolCallItem }) {
  if (call.change)
    return <Change path={call.change.path} patch={call.change.patch} />
  if (call.tool === "read" && call.state === "done" && call.output)
    return (
      <Code
        code={call.output}
        language={languageFromPath(call.target)}
        className="max-h-96 overflow-y-auto bg-paper-well px-3 py-2"
      />
    )
  return <Output text={call.output} following={call.state === "running"} />
}

function Output({
  text = "",
  following,
}: {
  text?: string
  following: boolean
}) {
  const box = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => {
    const element = box.current
    if (following && element) element.scrollTop = element.scrollHeight
  }, [text, following])
  return (
    <pre
      ref={box}
      data-output
      className={cn(
        "overflow-auto bg-paper-well px-3 py-2 whitespace-pre text-muted-foreground",
        following ? "max-h-32" : "max-h-96"
      )}
    >
      {text}
    </pre>
  )
}

/**
 * A change, hunk by hunk, as the Diff View draws it, numbered as the file
 * is; the unchanged lines between hunks are only counted, as the patch
 * doesn't hold them.
 */
function Change({ path, patch }: { path: string; patch: string }) {
  const { hunks } = readPatch(patch)
  return (
    <div data-diff className="max-h-96 overflow-y-auto">
      {hunks.map((hunk, i) => (
        <div key={i}>
          {hunk.unchanged > 0 && (
            <div className="border-b bg-paper-well py-1 pl-12 font-sans text-small text-muted-foreground">
              ⋯ {hunk.unchanged} unchanged{" "}
              {hunk.unchanged === 1 ? "line" : "lines"}
            </div>
          )}
          <DiffView
            oldText={hunk.oldText}
            newText={hunk.newText}
            path={path}
            startLine={hunk.startLine}
            view="unified"
            className="ligatures-none"
          >
            <DiffViewContent />
          </DiffView>
        </div>
      ))}
    </div>
  )
}
