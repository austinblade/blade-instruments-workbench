import { useNavigate } from "@tanstack/react-router"
import {
  ChevronRightIcon,
  CornerDownLeftIcon,
  FolderIcon,
  SearchIcon,
} from "lucide-react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { useWorkbench } from "@/components/ui/workbench"
import { cn } from "@/lib/utils"
import { useSessions } from "@/modules/connection"
import { StatusText, useNewSession } from "@/modules/sessions"
import { useSettings } from "@/modules/settings"

import { useHistoryNavigation } from "./history"
import {
  buildSearchItems,
  filterSearchGroups,
  type RankedItem,
  type SearchItem,
} from "./search-items"
import type { MatchRange } from "./search-match"

type SearchPaletteControl = {
  open: () => void
  close: () => void
  toggle: () => void
}

const SearchPaletteContext = createContext<SearchPaletteControl>({
  open: () => {},
  close: () => {},
  toggle: () => {},
})

export const useSearchPalette = () => useContext(SearchPaletteContext)

/** Mounts the `⌘K` Search palette and its global shortcut. */
export function SearchPaletteProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const toggle = useCallback(() => setIsOpen((v) => !v), [])

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setIsOpen((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    <SearchPaletteContext.Provider value={{ open, close, toggle }}>
      {children}
      {isOpen && <SearchPaletteDialog onClose={close} />}
    </SearchPaletteContext.Provider>
  )
}

function SearchPaletteDialog({ onClose }: { onClose: () => void }) {
  const sessions = useSessions()
  const navigate = useNavigate()
  const startNewSession = useNewSession()
  const { toggle: togglePanel, hidden } = useWorkbench()
  const settings = useSettings()
  const history = useHistoryNavigation()

  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const catalog = useMemo(
    () =>
      buildSearchItems({
        sessions,
        openSession: (id) =>
          void navigate({ to: "/sessions/$id", params: { id } }),
        startInProject: (path) => startNewSession(path),
        toggleRail: () => togglePanel("left"),
        toggleCanvas: hidden.right ? undefined : () => togglePanel("right"),
        openSettings: () => settings.open(),
        back: history.back,
        forward: history.forward,
        canBack: history.canBack,
        canForward: history.canForward,
      }),
    [
      sessions,
      navigate,
      startNewSession,
      togglePanel,
      hidden.right,
      settings,
      history,
    ]
  )

  const groups = useMemo(
    () => filterSearchGroups(query, catalog),
    [query, catalog]
  )
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const activeIndex = flat.length === 0 ? 0 : selected % flat.length

  const choose = (item: SearchItem) => {
    onClose()
    item.run()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      if (flat.length > 0) setSelected((i) => (i + 1) % flat.length)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      if (flat.length > 0)
        setSelected((i) => (i - 1 + flat.length) % flat.length)
    } else if (event.key === "Enter") {
      event.preventDefault()
      const current = flat[activeIndex]
      if (current) choose(current.item)
    } else if (event.key === "Escape") {
      event.preventDefault()
      onClose()
    }
  }

  let runningIndex = 0
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-search-palette
        aria-label="Search"
        className="top-16 max-w-dialog translate-y-0 gap-0 overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <div className="flex h-12 items-center gap-2 border-b border-border px-3">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={
              flat.length > 0 ? `${listId}-${activeIndex}` : undefined
            }
            aria-label="Search"
            placeholder="Search Sessions, Projects, and actions…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(0)
            }}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent text-small text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Kbd>esc</Kbd>
        </div>

        <div
          id={listId}
          role="listbox"
          aria-label="Search results"
          className="max-h-96 overflow-y-auto py-1"
        >
          {flat.length === 0 ? (
            <div className="px-4 py-8 text-center text-small text-muted-foreground">
              {query.trim() ? `No matches for “${query.trim()}”` : "No results"}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.label ?? "results"}>
                {group.label && (
                  <div className="px-3 pt-2 pb-1 font-pixel text-pixel-label text-muted-foreground uppercase">
                    {group.label}
                  </div>
                )}
                {group.items.map((entry) => {
                  const index = runningIndex++
                  return (
                    <PaletteRow
                      key={entry.item.id}
                      id={`${listId}-${index}`}
                      entry={entry}
                      selected={index === activeIndex}
                      onHover={() => setSelected(index)}
                      onSelect={() => choose(entry.item)}
                    />
                  )
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex h-8 items-center justify-between border-t border-border bg-muted px-3 font-pixel text-pixel-label text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>↑↓ navigate</span>
            <span>↵ open</span>
          </div>
          <span>
            {query.trim()
              ? `${flat.length} ${flat.length === 1 ? "match" : "matches"}`
              : `${flat.length} items`}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function PaletteRow({
  id,
  entry,
  selected,
  onHover,
  onSelect,
}: {
  id: string
  entry: RankedItem
  selected: boolean
  onHover: () => void
  onSelect: () => void
}) {
  const { item, titleRanges, detailRanges } = entry
  return (
    <button
      id={id}
      type="button"
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      data-search-kind={item.kind}
      onMouseEnter={onHover}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-small text-foreground",
        selected && "bg-muted"
      )}
    >
      <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
        <ItemIcon item={item} />
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="relative truncate font-medium">
          <Marked text={item.title} ranges={titleRanges} />
          {item.status && (
            <StatusText status={item.status} unread={item.unread} />
          )}
        </span>
        {item.detail && (
          <span className="truncate text-small text-muted-foreground">
            <Marked text={item.detail} ranges={detailRanges} />
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {item.shortcut ? (
          <Kbd>{item.shortcut}</Kbd>
        ) : (
          <span className="font-pixel text-pixel-label text-muted-foreground">
            {item.kind}
          </span>
        )}
        {selected && (
          <CornerDownLeftIcon className="size-3 text-muted-foreground" />
        )}
      </span>
    </button>
  )
}

function ItemIcon({ item }: { item: SearchItem }) {
  if (item.kind === "Project") return <FolderIcon className="size-4" />
  if (item.kind === "Action") return <ChevronRightIcon className="size-4" />
  const tone =
    item.status === "blocked"
      ? "size-2 bg-vermilion"
      : item.status === "working"
        ? "size-2 border border-straw"
        : item.unread
          ? "size-2 bg-celadon"
          : "size-1 bg-faint"
  return <span aria-hidden className={tone} />
}

function Marked({
  text,
  ranges,
}: {
  text: string
  ranges?: readonly MatchRange[]
}) {
  if (!ranges || ranges.length === 0) return <>{text}</>
  const parts: ReactNode[] = []
  let pos = 0
  for (const [start, end] of ranges) {
    if (start > pos) parts.push(text.slice(pos, start))
    parts.push(
      <mark
        key={start}
        className="bg-transparent font-medium text-primary underline underline-offset-2"
      >
        {text.slice(start, end)}
      </mark>
    )
    pos = end
  }
  if (pos < text.length) parts.push(text.slice(pos))
  return <>{parts}</>
}
