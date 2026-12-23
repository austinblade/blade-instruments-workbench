import type { SessionSummary } from "@workbench/host-api"
import { EllipsisIcon, FolderIcon, FolderOpenIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

import { useAskDelete } from "./delete-dialog"
import { useNewSession } from "./new-session"
import { byWorktree, nameOf } from "./rail-list"
import type { SessionActions } from "./session-actions"
import { ROW_BUTTON, SessionRow } from "./session-row"
import { WorktreeRow } from "./worktree-row"

/**
 * A Project in the Rail: its folder's name, which folds and unfolds it,
 * and its Sessions: its own, then each Worktree's under its branch. Folded,
 * it says how many it holds, and whether one is unread. Its menu, also on
 * right-click, opens a Session in it, or archives or deletes them all, its
 * Worktrees' too.
 */
export function ProjectRow({
  path,
  sessions,
  kept,
  openId,
  unfolded,
  actions,
}: {
  path: string
  /** The Sessions it lists. */
  sessions: readonly SessionSummary[]
  /** How many Sessions it holds on the Host, archived ones too. */
  kept: number
  openId: string | undefined
  /** Whether it starts unfolded: it holds the open Session, or a match. */
  unfolded: boolean
  actions: SessionActions
}) {
  const newSession = useNewSession()
  // Unfolded as it starts, until the person says otherwise.
  const [chosen, setChosen] = useState<boolean>()
  const [menu, setMenu] = useState(false)
  const askDelete = useAskDelete()
  const expanded = chosen ?? unfolded
  const name = nameOf(path)
  const Icon = expanded ? FolderOpenIcon : FolderIcon
  const { own, worktrees } = byWorktree(sessions)

  return (
    <li data-project={path} data-project-name={name}>
      <div
        className={cn(
          "group flex h-8 items-center pr-1 hover:bg-paper-well",
          menu && "bg-paper-well"
        )}
        onContextMenu={(event) => {
          event.preventDefault()
          setMenu(true)
        }}
      >
        <Button
          variant="ghost"
          size="sm"
          data-fold
          data-testid={`fold ${path}`}
          className="min-w-0 flex-1 justify-start px-2 hover:bg-transparent"
          aria-expanded={expanded}
          title={path}
          onClick={() => setChosen(!expanded)}
        >
          <Icon />
          <span className="min-w-0 flex-1 truncate text-left">{name}</span>
          {!expanded && (
            <FoldedCount
              count={sessions.length}
              unread={sessions.filter((s) => s.unread).length}
            />
          )}
        </Button>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`More for ${name}`}
              className={ROW_BUTTON}
            >
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => newSession(path)}>
              New Session in {name}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => void actions.archiveProject(path)}
            >
              Archive its Sessions
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() =>
                askDelete({
                  deleting: {
                    kind: "project",
                    name,
                    count: kept,
                    archived: kept - sessions.length,
                  },
                  onDelete: () => actions.deleteProject(path),
                })
              }
            >
              Delete its Sessions…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {expanded && (
        <ul aria-label={`Sessions in ${name}`} className="ml-4 border-l pl-1">
          {own.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              selected={session.id === openId}
              actions={actions}
            />
          ))}
          {worktrees.map((worktree) => (
            <WorktreeRow
              key={worktree.folder}
              worktree={worktree}
              openId={openId}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * What a folded Project holds: its count, and a mark when one is unread,
 * both said in words to a screen reader.
 */
function FoldedCount({ count, unread }: { count: number; unread: number }) {
  return (
    <>
      <span
        data-count
        aria-hidden
        className="font-mono text-small text-muted-foreground"
      >
        {count}
      </span>
      {unread > 0 && (
        <span data-unread aria-hidden className="size-2 bg-celadon" />
      )}
      <span className="sr-only">
        , {count} Session{count === 1 ? "" : "s"}
        {unread > 0 && `, ${unread} unread`}
      </span>
    </>
  )
}
