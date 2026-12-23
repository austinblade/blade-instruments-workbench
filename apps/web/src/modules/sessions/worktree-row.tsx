import { GitBranchIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"

import type { WorktreeGroup } from "./rail-list"
import type { SessionActions } from "./session-actions"
import { SessionRow } from "./session-row"

/**
 * A Worktree inside its repository's Project: its branch, which folds and
 * unfolds it, and its Sessions, nested as a Project's are.
 */
export function WorktreeRow({
  worktree,
  openId,
  actions,
}: {
  worktree: WorktreeGroup
  openId: string | undefined
  actions: SessionActions
}) {
  const [expanded, setExpanded] = useState(true)
  const { branch, folder, sessions } = worktree
  return (
    <li data-worktree={branch}>
      <div className="flex h-8 items-center pr-1 hover:bg-paper-well">
        <Button
          variant="ghost"
          size="sm"
          data-fold
          className="min-w-0 flex-1 justify-start px-2 hover:bg-transparent"
          aria-expanded={expanded}
          title={folder}
          onClick={() => setExpanded(!expanded)}
        >
          <GitBranchIcon />
          <span className="min-w-0 flex-1 truncate text-left text-muted-foreground">
            {branch}
          </span>
          {!expanded && (
            <span
              data-count
              className="font-mono text-small text-muted-foreground"
            >
              {sessions.length}
              <span className="sr-only">
                {` Session${sessions.length === 1 ? "" : "s"}`}
              </span>
            </span>
          )}
        </Button>
      </div>
      {expanded && (
        <ul aria-label={`Sessions in ${branch}`} className="ml-4 border-l pl-1">
          {sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              selected={session.id === openId}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </li>
  )
}
