/*
 * The Current Design's name in the board's header, as a menu: Rename,
 * Duplicate, Delete…, New design, Open another, Back to the library.
 * Rename swaps the name for a field: Enter keeps it, Escape doesn't.
 */

import { ChevronDown, ChevronRight } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import type { ExtensionWebClient } from "@workbench/extension-api"

import { useLibrary } from "./library.tsx"
import { CARD, PRIMARY, cn } from "./ui.tsx"

export type MenuActions = {
  readonly rename: (name: string) => void
  readonly duplicate: () => void
  readonly remove: () => void
  readonly create: () => void
  readonly open: (design: string | null) => void
}

const ITEM =
  "flex h-8 w-full items-center gap-2 px-3 text-left text-small text-ink hover:bg-paper-well aria-expanded:bg-paper-well"

function Item({
  onClick,
  children,
  danger,
  expanded,
}: {
  readonly onClick: () => void
  readonly children: ReactNode
  readonly danger?: boolean
  readonly expanded?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-haspopup={expanded === undefined ? undefined : "menu"}
      aria-expanded={expanded}
      className={cn(ITEM, danger && "text-vermilion")}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Closes on a press outside `ref`. */
function useOutside(
  ref: React.RefObject<HTMLElement | null>,
  close: () => void
) {
  useEffect(() => {
    const down = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close()
    }
    document.addEventListener("pointerdown", down)
    return () => document.removeEventListener("pointerdown", down)
  }, [ref, close])
}

function RenameField({
  name,
  onDone,
}: {
  readonly name: string
  readonly onDone: (next?: string) => void
}) {
  return (
    <input
      autoFocus
      aria-label="Design name"
      defaultValue={name}
      className="h-6 min-w-0 border border-graphite bg-paper px-1 text-small text-ink outline-offset-2 focus-visible:outline focus-visible:outline-ring"
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.key === "Escape") onDone()
        if (event.key !== "Enter") return
        const next = event.currentTarget.value.trim()
        onDone(next && next !== name ? next : undefined)
      }}
      onBlur={() => onDone()}
    />
  )
}

export function DesignMenu({
  client,
  design,
  name,
  actions,
}: {
  readonly client: ExtensionWebClient
  readonly design: string
  readonly name: string
  readonly actions: MenuActions
}) {
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(() => setOpen(false)).current
  useOutside(ref, close)
  if (renaming)
    return (
      <RenameField
        name={name}
        onDone={(next) => {
          setRenaming(false)
          if (next) actions.rename(next)
        }}
      />
    )
  const choose = (run: () => void) => () => {
    setOpen(false)
    run()
  }
  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Design: ${name}`}
        className="flex min-w-0 items-center gap-1 text-small text-ink hover:text-graphite"
        onClick={() => setOpen(!open)}
        data-design-name={name}
      >
        <span className="truncate">{name}</span>
        <ChevronDown className="size-3 shrink-0" aria-hidden />
      </button>
      {open && (
        <MenuList
          client={client}
          design={design}
          name={name}
          actions={actions}
          onRename={choose(() => setRenaming(true))}
          choose={choose}
        />
      )}
    </div>
  )
}

function MenuList({
  client,
  design,
  name,
  actions,
  onRename,
  choose,
}: {
  readonly client: ExtensionWebClient
  readonly design: string
  readonly name: string
  readonly actions: MenuActions
  readonly onRename: () => void
  readonly choose: (run: () => void) => () => void
}) {
  const [another, setAnother] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { library } = useLibrary(client, design)
  const others = library?.designs.filter((d) => d.id !== design) ?? []
  if (deleting)
    return (
      <div
        role="alertdialog"
        aria-label={`Delete ${name}`}
        className={`${CARD} absolute top-7 left-0 z-30 flex w-72 flex-col gap-2 p-3 text-small`}
      >
        <p>Delete “{name}” and its History? This can’t be undone.</p>
        <div className="flex justify-end">
          <button
            type="button"
            className={PRIMARY}
            onClick={choose(actions.remove)}
          >
            Delete
          </button>
        </div>
      </div>
    )
  return (
    <div
      role="menu"
      aria-label="Design"
      className={`${CARD} absolute top-7 left-0 z-30 flex w-56 flex-col py-1`}
    >
      <Item onClick={onRename}>Rename</Item>
      <Item onClick={choose(actions.duplicate)}>Duplicate</Item>
      <Item danger onClick={() => setDeleting(true)}>
        Delete…
      </Item>
      <hr className="my-1 border-rule" />
      <Item onClick={choose(actions.create)}>New design</Item>
      <Item expanded={another} onClick={() => setAnother(!another)}>
        Open another
        <ChevronRight
          className={cn("ml-auto size-3", another && "rotate-90")}
          aria-hidden
        />
      </Item>
      {another && (
        <div
          role="menu"
          aria-label="Open another"
          className="flex flex-col border-y border-rule bg-paper-well pl-3"
        >
          {others.length === 0 && (
            <p className="px-3 py-2 text-xs text-graphite">No other Designs.</p>
          )}
          {others.map((other) => (
            <Item key={other.id} onClick={choose(() => actions.open(other.id))}>
              {other.name}
            </Item>
          ))}
        </div>
      )}
      <Item onClick={choose(() => actions.open(null))}>
        Back to the library
      </Item>
    </div>
  )
}
