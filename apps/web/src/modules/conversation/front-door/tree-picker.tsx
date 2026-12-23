import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GitBranchIcon,
  GitForkIcon,
} from "lucide-react"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

export type TreeMode = "worktree" | "here"

/**
 * Front-door tray control for a git Project: a quiet ghost trigger that opens
 * a "Where to work" popover with a "New worktree" switch (auto-named branch)
 * and a searchable local Branch selector.
 */
export function TreePicker({
  branch,
  branches,
  mode,
  disabled,
  onModeChange,
  onBranchChange,
}: {
  branch: string
  branches: readonly string[]
  mode: TreeMode
  disabled: boolean
  onModeChange: (mode: TreeMode) => void
  onBranchChange: (branch: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [pickingBranch, setPickingBranch] = useState(false)
  const [query, setQuery] = useState("")
  const wrapRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setPickingBranch(false)
      setQuery("")
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("mousedown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("mousedown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (pickingBranch) searchRef.current?.focus()
  }, [pickingBranch])

  const filtered = branches.filter((name) =>
    name.toLowerCase().includes(query.trim().toLowerCase())
  )

  return (
    <div
      ref={wrapRef}
      data-project-branch={branch}
      className="inline-flex max-w-full sm:relative"
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={open}
        data-tree-mode={mode}
        disabled={disabled}
        onClick={() => setOpen((was) => !was)}
        className={cn(
          "max-w-full gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground",
          open && "border border-rule bg-paper-well text-foreground"
        )}
      >
        {mode === "worktree" ? (
          <>
            <GitForkIcon aria-hidden className="size-3 shrink-0" />
            <span>Worktree</span>
            <span className="max-w-28 truncate text-muted-foreground">
              {branch}
            </span>
          </>
        ) : (
          <>
            <GitBranchIcon aria-hidden className="size-3 shrink-0" />
            <span className="sr-only">Branch</span>
            <span className="max-w-36 truncate">{branch}</span>
          </>
        )}
        <ChevronDownIcon aria-hidden className="size-3 shrink-0" />
      </Button>

      {open && (
        <div
          data-tree-menu
          className="absolute top-full right-0 left-0 z-20 mt-1 flex flex-col border bg-background sm:right-auto sm:flex-row"
        >
          <div className="py-1 sm:w-60">
            <div className="px-3 py-1 font-pixel text-pixel-label text-muted-foreground uppercase">
              Where to work
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-small hover:bg-paper-well">
              <span className="flex items-center gap-2">
                <GitForkIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span>New worktree</span>
              </span>
              <Switch
                size="sm"
                aria-label="New worktree"
                checked={mode === "worktree"}
                onCheckedChange={(checked) =>
                  onModeChange(checked ? "worktree" : "here")
                }
              />
            </label>
            <button
              type="button"
              aria-label="Choose branch"
              aria-expanded={pickingBranch}
              onClick={() => setPickingBranch((was) => !was)}
              className={cn(
                "flex w-full items-center gap-2 px-3 py-2 text-left text-small hover:bg-paper-well",
                pickingBranch && "bg-paper-well"
              )}
            >
              <GitBranchIcon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
              <span>Branch</span>
              <span className="ml-auto max-w-24 truncate text-muted-foreground">
                {branch}
              </span>
              <ChevronRightIcon
                aria-hidden
                className="size-3 shrink-0 text-muted-foreground"
              />
            </button>
          </div>

          {pickingBranch && (
            <BranchSubmenu
              searchRef={searchRef}
              query={query}
              onQuery={setQuery}
              branches={filtered}
              selected={branch}
              onSelect={(name) => {
                onBranchChange(name)
                setPickingBranch(false)
                setOpen(false)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

/**
 * The branch list: a search field that keeps the focus, as a combobox,
 * with the arrows moving through the matches and Enter choosing one.
 */
function BranchSubmenu({
  searchRef,
  query,
  onQuery,
  branches,
  selected,
  onSelect,
}: {
  searchRef: React.RefObject<HTMLInputElement | null>
  query: string
  onQuery: (value: string) => void
  branches: readonly string[]
  selected: string
  onSelect: (branch: string) => void
}) {
  const listId = useId()
  // The chosen branch, until the search narrows the list.
  const [highlighted, setHighlighted] = useState(() =>
    Math.max(0, branches.indexOf(selected))
  )
  const active = branches[highlighted]
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = branches.length
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault()
      setHighlighted((i) => (i + 1) % count)
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault()
      setHighlighted((i) => (i - 1 + count) % count)
    } else if (event.key === "Enter" && active) {
      event.preventDefault()
      onSelect(active)
    }
  }
  return (
    <div
      data-branch-submenu
      className="border-t bg-background sm:w-60 sm:border-t-0 sm:border-l"
    >
      <input
        ref={searchRef}
        type="text"
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={active ? `${listId}-${highlighted}` : undefined}
        aria-label="Search branches"
        placeholder="Search branches"
        value={query}
        onChange={(event) => {
          onQuery(event.target.value)
          setHighlighted(0)
        }}
        onKeyDown={onKeyDown}
        className="block h-9 w-full border-b bg-background px-3 text-small outline-none placeholder:text-muted-foreground"
      />
      <div
        id={listId}
        role="listbox"
        aria-label="Branches"
        className="max-h-56 overflow-y-auto py-1"
      >
        {branches.map((name, i) => (
          <button
            key={name}
            id={`${listId}-${i}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={i === highlighted}
            aria-checked={name === selected}
            data-branch-option={name}
            onMouseEnter={() => setHighlighted(i)}
            onClick={() => onSelect(name)}
            className="grid w-full grid-cols-[16px_1fr] items-center gap-x-2 px-3 py-1 text-left text-small aria-selected:bg-paper-well"
          >
            {name === selected ? (
              <CheckIcon aria-hidden className="size-4" />
            ) : (
              <span aria-hidden />
            )}
            <span className="truncate">{name}</span>
          </button>
        ))}
        {branches.length === 0 && (
          <p className="p-3 text-small text-muted-foreground">
            No matching branches.
          </p>
        )}
      </div>
    </div>
  )
}
