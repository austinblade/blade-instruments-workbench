import { Link, useParams } from "@tanstack/react-router"
import type { SessionSummary } from "@workbench/host-api"
import {
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  ListFilterIcon,
  SquarePenIcon,
} from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import { useSessions } from "@/modules/connection"

import { useNewSession } from "./new-session"
import { StatusMark } from "./status-mark"

/** A Project's name: its folder's. */
const nameOf = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** Sessions by Project, in the order each Project first appeared. */
function byProject(sessions: SessionSummary[]) {
  const projects = new Map<string, SessionSummary[]>()
  for (const session of sessions)
    projects.set(session.project, [
      session,
      ...(projects.get(session.project) ?? []),
    ])
  return [...projects]
}

/** The Rail's Sessions: New Session, then each Project and its Sessions. */
export function SessionsRail() {
  const newSession = useNewSession()
  const sessions = useSessions()
  const { id: openId } = useParams({ strict: false })
  const openProject = sessions.find((s) => s.id === openId)?.project
  const projects = byProject(sessions)

  return (
    <div className="flex flex-col gap-2 pb-4">
      <div className="px-2">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start px-2"
          onClick={newSession}
        >
          <SquarePenIcon />
          <span className="flex-1 text-left">New Session</span>
          <Kbd>⌘N</Kbd>
        </Button>
      </div>
      <section aria-labelledby="rail-sessions" className="flex flex-col">
        <header className="flex h-8 items-center gap-1 pr-2 pl-4">
          <h2
            id="rail-sessions"
            className="flex-1 font-pixel text-pixel-label text-muted-foreground uppercase"
          >
            Sessions
          </h2>
          <Button variant="ghost" size="icon-sm" aria-label="Sort and filter">
            <ListFilterIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Add a Project">
            <FolderPlusIcon />
          </Button>
        </header>
        {projects.length === 0 ? (
          <p className="px-4 py-2 text-small text-muted-foreground">
            No Projects yet. A Project appears here when you open its first
            Session.
          </p>
        ) : (
          <ul className="flex flex-col px-2">
            {projects.map(([path, inProject]) => (
              <ProjectRow
                key={path}
                path={path}
                sessions={inProject}
                openId={openId}
                holdsOpen={path === openProject}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function ProjectRow({
  path,
  sessions,
  openId,
  holdsOpen,
}: {
  path: string
  sessions: SessionSummary[]
  openId: string | undefined
  holdsOpen: boolean
}) {
  // Open while it holds the open Session, until the person says otherwise.
  const [chosen, setChosen] = useState<boolean>()
  const expanded = chosen ?? holdsOpen
  const name = nameOf(path)
  const Icon = expanded ? FolderOpenIcon : FolderIcon
  return (
    <li data-project={path} data-project-name={name}>
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start px-2"
        aria-expanded={expanded}
        title={path}
        onClick={() => setChosen(!expanded)}
      >
        <Icon />
        <span className="truncate">{name}</span>
      </Button>
      {expanded && (
        <ul aria-label={`Sessions in ${name}`} className="ml-4 border-l pl-1">
          {sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              selected={session.id === openId}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

function SessionRow({
  session,
  selected,
}: {
  session: SessionSummary
  selected: boolean
}) {
  const name = session.name ?? "New Session"
  return (
    <li>
      <Link
        to="/sessions/$id"
        params={{ id: session.id }}
        data-session={session.id}
        data-session-name={session.name ?? ""}
        data-status={session.status}
        aria-current={selected ? "page" : undefined}
        title={name}
        className={cn(
          "flex h-8 items-center gap-2 px-2 text-small hover:bg-paper-well",
          selected && "bg-paper-well",
          !session.name && "text-muted-foreground"
        )}
      >
        <StatusMark status={session.status} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
      </Link>
    </li>
  )
}
