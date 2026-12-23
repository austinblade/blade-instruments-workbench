import {
  CheckIcon,
  ChevronDownIcon,
  FolderIcon,
  FolderPlusIcon,
} from "lucide-react"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"

import { FolderBrowser } from "./folder-browser"
import { filterProjects, projectName, type RecentProject } from "./recent"

/**
 * The Project picker on the front door's tray: a trigger chip that opens a
 * menu with Search Projects, recent Projects (newest first, check on the
 * chosen one), and Add a Project… which turns the menu into the Host's
 * folder browser.
 */
export function ProjectMenu({
  project,
  recent,
  onChoose,
  openBrowseSignal,
}: {
  project: string | undefined
  recent: readonly RecentProject[]
  onChoose: (path: string) => void
  /** Increments when the Rail's "Add a Project" button asks to browse. */
  openBrowseSignal: number
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"recent" | "browse">("recent")
  const [query, setQuery] = useState("")
  const [highlighted, setHighlighted] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (openBrowseSignal === 0) return
    setOpen(true)
    setMode("browse")
  }, [openBrowseSignal])

  useEffect(() => {
    if (!open || mode !== "recent") return
    searchRef.current?.focus()
  }, [open, mode])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener("mousedown", onPointerDown)
    return () => window.removeEventListener("mousedown", onPointerDown)
  }, [open])

  const shown = filterProjects(recent, query)
  useEffect(() => setHighlighted(0), [query, open])

  const toggle = () => {
    setOpen((was) => {
      if (!was) {
        setMode("recent")
        setQuery("")
      }
      return !was
    })
  }

  const pick = (path: string) => {
    onChoose(path)
    setOpen(false)
    setQuery("")
  }

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault()
      setOpen(false)
    } else if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "o"
    ) {
      event.preventDefault()
      setMode("browse")
    } else if (event.key === "ArrowDown" && shown.length > 0) {
      event.preventDefault()
      setHighlighted((i) => (i + 1) % shown.length)
    } else if (event.key === "ArrowUp" && shown.length > 0) {
      event.preventDefault()
      setHighlighted((i) => (i - 1 + shown.length) % shown.length)
    } else if (event.key === "Enter" && shown[highlighted]) {
      event.preventDefault()
      pick(shown[highlighted].path)
    }
  }

  return (
    <div ref={wrapRef}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={
          project ? `Project: ${projectName(project)}` : "Choose a Project"
        }
        data-project-chip
        onClick={toggle}
        className={cn(
          "max-w-full gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground",
          open && "border border-rule bg-paper-well text-foreground",
          !project && "border border-dashed border-rule text-muted-foreground"
        )}
      >
        <FolderIcon aria-hidden className="size-3 shrink-0" />
        <span className="truncate">
          {project ? projectName(project) : "Choose a Project"}
        </span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0" />
      </Button>

      {open && (
        <div
          data-project-menu
          className="absolute top-full left-0 z-20 mt-1 w-96 max-w-full border bg-background"
        >
          {mode === "browse" ? (
            <FolderBrowser
              onBack={() => setMode("recent")}
              onUse={pick}
              onClose={() => setOpen(false)}
            />
          ) : (
            <RecentMenu
              searchRef={searchRef}
              query={query}
              onQuery={setQuery}
              onKeyDown={onSearchKey}
              project={project}
              shown={shown}
              highlighted={highlighted}
              onHighlight={setHighlighted}
              onPick={pick}
              onBrowse={() => setMode("browse")}
            />
          )}
        </div>
      )}
    </div>
  )
}

function RecentMenu({
  searchRef,
  query,
  onQuery,
  onKeyDown,
  project,
  shown,
  highlighted,
  onHighlight,
  onPick,
  onBrowse,
}: {
  searchRef: React.RefObject<HTMLInputElement | null>
  query: string
  onQuery: (q: string) => void
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
  project: string | undefined
  shown: readonly RecentProject[]
  highlighted: number
  onHighlight: (i: number) => void
  onPick: (path: string) => void
  onBrowse: () => void
}) {
  const listId = useId()
  return (
    <div>
      <input
        ref={searchRef}
        type="text"
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={
          shown[highlighted] ? `${listId}-${highlighted}` : undefined
        }
        aria-label="Search Projects"
        placeholder="Search Projects"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={onKeyDown}
        className="block h-10 w-full border-b bg-background px-3 text-small outline-none placeholder:text-muted-foreground"
      />
      <div
        id={listId}
        role="listbox"
        aria-label="Recent Projects"
        className="max-h-60 overflow-y-auto py-1"
      >
        {shown.length > 0 && (
          <div
            aria-hidden
            className="px-3 py-1 font-pixel text-pixel-label text-muted-foreground uppercase"
          >
            Recent
          </div>
        )}
        {shown.map((item, i) => (
          <button
            key={item.path}
            id={`${listId}-${i}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={i === highlighted}
            aria-checked={item.path === project}
            data-recent-project={item.name}
            onMouseEnter={() => onHighlight(i)}
            onClick={() => onPick(item.path)}
            className="grid w-full grid-cols-[16px_16px_1fr] items-center gap-x-2 px-3 py-1 text-left text-small aria-selected:bg-paper-well"
          >
            {item.path === project ? (
              <CheckIcon aria-hidden className="size-4" />
            ) : (
              <span aria-hidden />
            )}
            <FolderIcon aria-hidden className="size-4 text-muted-foreground" />
            <span className="truncate">{item.name}</span>
          </button>
        ))}
        {shown.length === 0 && query.trim() !== "" && (
          <p className="p-3 text-small text-muted-foreground">
            No matching Projects.
          </p>
        )}
        <div className="my-1 border-t" />
        <button
          type="button"
          onClick={onBrowse}
          className="grid w-full grid-cols-[16px_16px_1fr_auto] items-center gap-x-2 px-3 py-1 text-left text-small hover:bg-paper-well"
        >
          <span aria-hidden />
          <FolderPlusIcon
            aria-hidden
            className="size-4 text-muted-foreground"
          />
          <span className="truncate">Add a Project…</span>
          <Kbd>⌘O</Kbd>
        </button>
      </div>
    </div>
  )
}
