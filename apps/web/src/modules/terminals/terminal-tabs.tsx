import type { TerminalSummary } from "@workbench/host-api"
import { PlusIcon, RotateCwIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

function shortCwd(cwd: string): string {
  const parts = cwd.split("/").filter(Boolean)
  return parts.length <= 2 ? cwd : `…/${parts.slice(-2).join("/")}`
}

/**
 * Only disambiguate duplicate titles (e.g. two `zsh` tabs → `zsh`, `zsh 2`)
 * so custom names like `server` stay clean without a trailing number.
 */
function displayLabel(
  terminals: readonly TerminalSummary[],
  index: number
): string {
  const title = terminals[index]?.title || "shell"
  let seen = 0
  for (let i = 0; i <= index; i++) {
    if ((terminals[i]?.title || "shell") === title) seen++
  }
  return seen === 1 ? title : `${title} ${seen}`
}

function moveBefore(
  terminals: readonly TerminalSummary[],
  fromId: string,
  toId: string
): string[] | null {
  if (fromId === toId) return null
  const ids = terminals.map((t) => t.id)
  const fromIdx = ids.indexOf(fromId)
  const toIdx = ids.indexOf(toId)
  if (fromIdx === -1 || toIdx === -1) return null
  ids.splice(fromIdx, 1)
  const insertAt = ids.indexOf(toId)
  ids.splice(insertAt, 0, fromId)
  return ids
}

type Props = {
  terminals: readonly TerminalSummary[]
  activeId: string | null
  onSelect: (id: string) => void
  onOpen: () => void
  onClose: (id: string) => void
  onRestart: (id: string) => void
  onRename: (id: string, title: string) => void
  onReorder: (ids: string[]) => void
}

/**
 * The compact shell tab strip inside the Terminal Canvas View: supports
 * inline rename on double-click and drag-and-drop tab reordering.
 */
export function TerminalTabs({
  terminals,
  activeId,
  onSelect,
  onOpen,
  onClose,
  onRestart,
  onRename,
  onReorder,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editingId) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [editingId])

  const startRename = (term: TerminalSummary) => {
    setEditingId(term.id)
    setDraft(term.title)
  }

  const commitRename = () => {
    if (!editingId) return
    const id = editingId
    const next = draft
    setEditingId(null)
    onRename(id, next)
  }

  const cancelRename = () => {
    setEditingId(null)
  }

  const activeTerminal = terminals.find((t) => t.id === activeId) ?? null

  return (
    <div
      role="tablist"
      aria-label="Terminals"
      className="flex h-8 shrink-0 items-stretch gap-px overflow-x-auto border-b border-rule bg-paper px-2"
    >
      {terminals.map((term, index) => {
        const isActive = term.id === activeId
        const isEditing = term.id === editingId
        const label = displayLabel(terminals, index)
        const isDropTarget =
          dropTargetId === term.id &&
          draggingId !== null &&
          draggingId !== term.id

        return (
          <div
            key={term.id}
            role="tab"
            aria-selected={isActive}
            data-terminal-tab={term.id}
            data-terminal-status={term.status}
            draggable={!isEditing}
            onDragStart={(event) => {
              setDraggingId(term.id)
              event.dataTransfer.effectAllowed = "move"
              event.dataTransfer.setData("text/plain", term.id)
            }}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = "move"
              if (dropTargetId !== term.id) setDropTargetId(term.id)
            }}
            onDragLeave={() => {
              if (dropTargetId === term.id) setDropTargetId(null)
            }}
            onDrop={(event) => {
              event.preventDefault()
              const sourceId =
                draggingId || event.dataTransfer.getData("text/plain")
              setDraggingId(null)
              setDropTargetId(null)
              if (!sourceId) return
              const nextOrder = moveBefore(terminals, sourceId, term.id)
              if (nextOrder) onReorder(nextOrder)
            }}
            onDragEnd={() => {
              setDraggingId(null)
              setDropTargetId(null)
            }}
            className={cn(
              "flex shrink-0 items-center gap-1 border-l border-transparent px-2 text-xs text-muted-foreground",
              isActive && "bg-paper-well font-medium text-foreground",
              isDropTarget && "border-l-foreground",
              draggingId === term.id && "opacity-50"
            )}
          >
            {isEditing ? (
              <div className="flex items-center gap-1">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0",
                    term.status === "running" ? "bg-celadon" : "bg-faint"
                  )}
                />
                <input
                  ref={inputRef}
                  type="text"
                  aria-label="Rename Terminal"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault()
                      commitRename()
                    } else if (event.key === "Escape") {
                      event.preventDefault()
                      cancelRename()
                    }
                  }}
                  className="w-24 border-b border-foreground bg-transparent text-xs text-foreground outline-none"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onSelect(term.id)}
                onDoubleClick={() => startRename(term)}
                title="Double-click to rename, drag to reorder"
                className="flex items-center gap-1 whitespace-nowrap"
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0",
                    term.status === "running" ? "bg-celadon" : "bg-faint"
                  )}
                />
                <span>{label}</span>
                {term.status === "exited" ? (
                  <span className="text-muted-foreground">· exited</span>
                ) : null}
              </button>
            )}
            <button
              type="button"
              aria-label={`Close ${label}`}
              onClick={() => onClose(term.id)}
              className="flex size-6 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <XIcon aria-hidden className="size-3" />
            </button>
          </div>
        )
      })}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="New Terminal"
        title="New Terminal"
        onClick={onOpen}
        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
      >
        <PlusIcon aria-hidden className="size-3" />
      </Button>
      {activeTerminal?.status === "exited" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Restart Terminal"
          onClick={() => onRestart(activeTerminal.id)}
          className="h-8 gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
        >
          <RotateCwIcon aria-hidden className="size-3" />
          Restart
        </Button>
      )}
      {activeTerminal && (
        <span
          title={activeTerminal.cwd}
          className="ml-auto max-w-48 shrink-0 self-center truncate pl-2 font-mono text-pixel-label text-muted-foreground lg:max-w-none"
        >
          {shortCwd(activeTerminal.cwd)}
        </span>
      )}
    </div>
  )
}
