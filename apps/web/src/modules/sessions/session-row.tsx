import { Link } from "@tanstack/react-router"
import type { SessionSummary } from "@workbench/host-api"
import { EllipsisIcon, PinIcon, PinOffIcon } from "lucide-react"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { useAskDelete } from "./delete-dialog"
import { railStatus } from "./rail-list"
import type { SessionActions } from "./session-actions"
import { StatusMark, StatusText } from "./status-mark"
import { SubagentHint } from "./subagent-hint"

/**
 * The small buttons at a row's end: they take no room until a person
 * points at the row or tabs into it, so the name has the width. A touch
 * screen can't point, so there they always show.
 */
export const ROW_BUTTON =
  "hidden size-6 shrink-0 text-graphite group-focus-within:inline-flex group-hover:inline-flex data-[state=open]:inline-flex pointer-coarse:inline-flex"

/** What the Rail calls a Session before its first Prompt names it. */
export const UNTITLED = "Untitled Session"

/**
 * One Session in the Rail: its Status and name, which open it; a pin and
 * a menu, also on right-click, to stop, rename, archive or delete it. It
 * is renamed in place. `where` names its Project, where the row is apart
 * from it. Under it, its Subagents, if its Agent delegated.
 */
export function SessionRow({
  session,
  selected,
  actions,
  where,
}: {
  session: SessionSummary
  selected: boolean
  actions: SessionActions
  where?: string
}) {
  const [menu, setMenu] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const askDelete = useAskDelete()
  const name = session.name ?? UNTITLED
  const working = session.status !== "idle"
  return (
    <li
      data-session-row={session.name ?? ""}
      data-status={railStatus(session)}
      data-unread={session.unread || undefined}
      className="group"
      onContextMenu={(event) => {
        event.preventDefault()
        setMenu(true)
      }}
    >
      {renaming ? (
        <RenameField
          name={session.name ?? ""}
          onDone={(to) => {
            setRenaming(false)
            if (to && to !== session.name) void actions.rename(session, to)
          }}
        />
      ) : (
        <div
          className={cn(
            "flex h-8 items-center pr-1 hover:bg-paper-well",
            (selected || menu) && "bg-paper-well"
          )}
        >
          <SessionLink session={session} selected={selected} where={where} />
          {!session.archived && (
            <Button
              variant="ghost"
              size="icon-sm"
              data-pin
              aria-label={session.pinned ? `Unpin ${name}` : `Pin ${name}`}
              aria-pressed={session.pinned}
              className={cn(ROW_BUTTON, session.pinned && "text-ink")}
              onClick={() => void actions.pin(session, !session.pinned)}
            >
              {session.pinned ? <PinOffIcon /> : <PinIcon />}
            </Button>
          )}
          <SessionMenu
            session={session}
            name={name}
            open={menu}
            onOpenChange={setMenu}
            shown={selected}
            actions={actions}
            onRename={() => setRenaming(true)}
            onDelete={() =>
              askDelete({
                deleting: { kind: "session", name, working },
                onDelete: () => actions.delete(session),
              })
            }
          />
        </div>
      )}
      <SubagentHint session={session} />
    </li>
  )
}

/**
 * A Session's Status and name, which open it; its Project's name too, when
 * the row is apart from it. An unread one stands out.
 */
function SessionLink({
  session,
  selected,
  where,
}: {
  session: SessionSummary
  selected: boolean
  where?: string
}) {
  const name = session.name ?? UNTITLED
  const status = railStatus(session)
  return (
    <Link
      to="/sessions/$id"
      params={{ id: session.id }}
      data-session={session.id}
      data-session-name={session.name ?? ""}
      aria-current={selected ? "page" : undefined}
      title={name}
      className={cn(
        "flex h-full min-w-0 flex-1 items-center gap-2 px-2 text-small",
        !session.name && "text-muted-foreground",
        session.unread && "font-medium"
      )}
    >
      <StatusMark status={status} open={selected} unread={session.unread} />
      {/* Relative, so the status words are clipped with the name and
          don't widen the Rail from past its end. */}
      <span className="relative min-w-0 flex-1 truncate">
        {name}
        <StatusText status={status} unread={session.unread} />
      </span>
      {session.agent && (
        <span
          data-session-agent={session.agent}
          className="shrink-0 border border-rule px-1 font-mono text-pixel-label text-muted-foreground"
        >
          {session.agent}
        </span>
      )}
      {where && (
        <span className="shrink-0 text-small text-muted-foreground">
          {where}
        </span>
      )}
    </Link>
  )
}

/**
 * A Session's menu, from its ⋯ button or a right-click: pin, rename, stop
 * while it works, archive or restore, and delete.
 */
function SessionMenu({
  session,
  name,
  open,
  onOpenChange,
  shown,
  actions,
  onRename,
  onDelete,
}: {
  session: SessionSummary
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Its button shows without pointing at the row. */
  shown: boolean
  actions: SessionActions
  onRename: () => void
  onDelete: () => void
}) {
  // Renaming takes the focus to its field, not back to this button.
  const toField = useRef(false)
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          data-more
          aria-label={`More for ${name}`}
          className={cn(ROW_BUTTON, shown && "inline-flex")}
        >
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (toField.current) event.preventDefault()
          toField.current = false
        }}
      >
        {!session.archived && (
          <DropdownMenuItem
            onSelect={() => void actions.pin(session, !session.pinned)}
          >
            {session.pinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={() => {
            toField.current = true
            onRename()
          }}
        >
          Rename
        </DropdownMenuItem>
        {session.status !== "idle" && (
          <DropdownMenuItem onSelect={() => void actions.stop(session)}>
            Stop
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => void actions.archive(session, !session.archived)}
        >
          {session.archived ? "Restore" : "Archive"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          Delete…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Renaming in place: Enter renames, Escape keeps the name, and leaving
 * the field renames as Enter does.
 */
function RenameField({
  name,
  onDone,
}: {
  name: string
  onDone: (name: string | null) => void
}) {
  const [text, setText] = useState(name)
  const field = useRef<HTMLInputElement>(null)
  // A person asked to rename it: the field is where they are now.
  useEffect(() => field.current?.select(), [])
  const finish = (keep: boolean) => onDone(keep ? text.trim() || null : null)
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") finish(true)
    if (event.key === "Escape") {
      event.stopPropagation()
      finish(false)
    }
  }
  return (
    <div className="flex flex-col gap-1 bg-paper-well px-2 py-1">
      <Input
        ref={field}
        aria-label="Session name"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => finish(true)}
        className="h-6 border-ink px-2 text-small"
      />
      <span className="pl-1 text-small text-muted-foreground">
        ↵ renames · esc keeps the name
      </span>
    </div>
  )
}
