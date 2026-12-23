import type { ResultOf } from "@workbench/host-api"
import { ArrowLeftIcon, ChevronRightIcon, FolderIcon } from "lucide-react"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { useHost } from "@/modules/connection"

import { childPath, displayPath, filterFolders } from "./recent"

type Listed = ResultOf<"list_folders">

type State =
  | {
      kind: "loading"
      path: string | undefined
      home: string
      parent: string | null
    }
  | { kind: "ready"; listed: Listed }
  | {
      kind: "failed"
      path: string
      home: string
      parent: string | null
      message: string
    }

/**
 * In-workbench folder browser over the Host's disk: starts at the Host's
 * home, shows visible subfolders only, goes up all the way to `/`, and
 * lets the person choose the current folder as the Session's Project.
 */
export function FolderBrowser({
  onBack,
  onUse,
  onClose,
}: {
  onBack: () => void
  onUse: (path: string) => void
  onClose: () => void
}) {
  const host = useHost()
  const [target, setTarget] = useState<string | undefined>(undefined)
  const [state, setState] = useState<State>({
    kind: "loading",
    path: undefined,
    home: "",
    parent: null,
  })
  const [query, setQuery] = useState("")
  const [highlighted, setHighlighted] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    let active = true
    setQuery("")
    setHighlighted(0)
    host.listFolders(target).then(
      (listed) => {
        if (active) setState({ kind: "ready", listed })
      },
      (failed: Error) => {
        if (!active) return
        setState((prev) => {
          const home = prev.kind === "ready" ? prev.listed.home : prev.home
          return {
            kind: "failed",
            path: target ?? (home || "~"),
            home,
            parent: prev.kind === "ready" ? prev.listed.path : prev.parent,
            message: failed.message,
          }
        })
      }
    )
    return () => {
      active = false
    }
  }, [host, target])

  const shownPath =
    state.kind === "ready"
      ? displayPath(state.listed.path, state.listed.home)
      : state.path
        ? displayPath(state.path, state.home)
        : "~"

  const parent = state.kind === "ready" ? state.listed.parent : state.parent
  const currentPath = state.kind === "ready" ? state.listed.path : undefined
  const folders =
    state.kind === "ready" ? filterFolders(state.listed.folders, query) : []

  useEffect(() => setHighlighted(0), [query])

  const enter = (name: string) => {
    if (!currentPath) return
    setTarget(childPath(currentPath, name))
  }

  const goUp = () => {
    if (parent !== null) setTarget(parent)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault()
      onClose()
    } else if (event.key === "ArrowDown" && folders.length > 0) {
      event.preventDefault()
      setHighlighted((i) => (i + 1) % folders.length)
    } else if (event.key === "ArrowUp" && folders.length > 0) {
      event.preventDefault()
      setHighlighted((i) => (i - 1 + folders.length) % folders.length)
    } else if (event.key === "Enter" && folders[highlighted]) {
      event.preventDefault()
      enter(folders[highlighted])
    } else if (event.key === "ArrowLeft" && query === "" && parent !== null) {
      event.preventDefault()
      goUp()
    }
  }

  return (
    <div data-folder-browser>
      <div className="flex items-center gap-1 border-b p-1">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Up a folder"
          disabled={parent === null}
          onClick={goUp}
        >
          <ArrowLeftIcon className="size-4" />
        </Button>
        <span
          dir="rtl"
          className="min-w-0 flex-1 truncate text-left font-mono text-code"
          data-browser-path
        >
          <bdi>{shownPath}</bdi>
        </span>
      </div>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={
          folders[highlighted] ? `${listId}-${highlighted}` : undefined
        }
        aria-label="Filter folders"
        placeholder={`Filter ${shownPath}`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
        className="block h-10 w-full border-b bg-background px-3 text-small outline-none placeholder:text-muted-foreground"
      />
      <div
        id={listId}
        role="listbox"
        aria-label="Folders"
        className="max-h-60 overflow-y-auto py-1"
      >
        <FolderRows
          state={state}
          folders={folders}
          highlighted={highlighted}
          onHighlight={setHighlighted}
          onEnter={enter}
          listId={listId}
        />
      </div>
      <div className="flex items-center gap-2 border-t p-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          Back to Recent
        </Button>
        <span className="flex-1" />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!currentPath}
          onClick={() => currentPath && onUse(currentPath)}
        >
          Use this folder
        </Button>
      </div>
    </div>
  )
}

function FolderRows({
  state,
  folders,
  highlighted,
  onHighlight,
  onEnter,
  listId,
}: {
  state: State
  folders: readonly string[]
  highlighted: number
  onHighlight: (i: number) => void
  onEnter: (name: string) => void
  /** The listbox's id: each option's is it and its index. */
  listId: string
}) {
  if (state.kind === "failed") {
    return (
      <p role="alert" className="p-3 text-small text-destructive">
        {state.message}
      </p>
    )
  }
  if (state.kind === "loading") {
    return <p className="p-3 text-small text-muted-foreground">Loading…</p>
  }
  if (folders.length === 0) {
    return (
      <p className="p-3 text-small text-muted-foreground">
        No folders in here.
      </p>
    )
  }
  return (
    <>
      {folders.map((name, i) => (
        <button
          key={name}
          id={`${listId}-${i}`}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={i === highlighted}
          data-folder={name}
          onMouseEnter={() => onHighlight(i)}
          onClick={() => onEnter(name)}
          className="grid w-full grid-cols-[16px_16px_1fr_auto] items-center gap-x-2 px-3 py-1 text-left text-small aria-selected:bg-paper-well"
        >
          <span aria-hidden />
          <FolderIcon aria-hidden className="size-4 text-muted-foreground" />
          <span className="truncate">{name}</span>
          <ChevronRightIcon
            aria-hidden
            className="size-3 text-muted-foreground"
          />
        </button>
      ))}
    </>
  )
}
