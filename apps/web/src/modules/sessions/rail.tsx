import { useParams } from "@tanstack/react-router"
import type { SessionSummary } from "@workbench/host-api"
import {
  ChevronRightIcon,
  FolderPlusIcon,
  ListFilterIcon,
  SearchIcon,
  SquarePenIcon,
  XIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import { useSessions } from "@/modules/connection"

import { useNewSession } from "./new-session"
import { ProjectRow } from "./project-row"
import {
  byProject,
  listing,
  nameOf,
  pinned,
  projectOf,
  subagentsBySession,
  withoutSubagents,
} from "./rail-list"
import { useSessionActions, type SessionActions } from "./session-actions"
import { useReadingOpen } from "./reading"
import { SessionRow } from "./session-row"
import { SubagentsBySession } from "./subagent-hint"

const HEADING = "font-pixel text-pixel-label text-muted-foreground uppercase"

/**
 * The Rail's Sessions: New Session, the Pinned Sessions, then each Project
 * and its Sessions. Filtering shows only the matches, every Project with
 * one unfolded, and the archived matches on a shelf of their own. A
 * Subagent is listed under the Session that delegated to it, never beside.
 */
export function SessionsRail() {
  const newSession = useNewSession()
  const all = useSessions()
  const sessions = withoutSubagents(all)
  const actions = useSessionActions()
  const { id: openId } = useParams({ strict: false })
  // The filter, while a person filters: null when they don't.
  const [query, setQuery] = useState<string | null>(null)
  const filtering = query !== null
  const { listed, archived } = listing(sessions, query)
  const open = all.find((s) => s.id === openId)
  // A Subagent open: its Project is the Session's that delegated.
  const delegator = all.find((s) => s.id === open?.subagent?.delegatedBy)
  const openProject = open && projectOf(delegator ?? open)
  useReadingOpen(open)
  const kept = (path: string) =>
    sessions.filter((s) => projectOf(s) === path).length

  return (
    <SubagentsBySession value={subagentsBySession(all)}>
      <div className="flex flex-col gap-2 pb-4">
        <div className="px-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start px-2"
            onClick={() => newSession()}
          >
            <SquarePenIcon />
            <span className="flex-1 text-left">New Session</span>
            <Kbd>⌘N</Kbd>
          </Button>
        </div>
        {!filtering && (
          <PinnedSessions
            sessions={pinned(sessions)}
            openId={openId}
            actions={actions}
          />
        )}
        <section aria-labelledby="rail-sessions" className="flex flex-col">
          <header className="flex h-8 items-center gap-1 pr-2 pl-4">
            <h2 id="rail-sessions" className={cn("flex-1", HEADING)}>
              Sessions
            </h2>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Filter Sessions"
              aria-pressed={filtering}
              className={cn(filtering && "bg-paper-well")}
              onClick={() => setQuery(filtering ? null : "")}
            >
              <ListFilterIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Add a Project"
              onClick={() => newSession(undefined, { browse: true })}
            >
              <FolderPlusIcon />
            </Button>
          </header>
          {filtering && <Filter query={query} onChange={setQuery} />}
          <RailEmpty
            query={query}
            sessions={sessions.length}
            found={listed.length + archived.length}
            listed={listed.length}
          />
          {listed.length > 0 && (
            <ul className="flex flex-col px-2">
              {byProject(listed).map(([path, inProject]) => (
                <ProjectRow
                  key={`${path}${filtering ? "?" : ""}`}
                  path={path}
                  sessions={inProject}
                  kept={kept(path)}
                  openId={openId}
                  unfolded={filtering || path === openProject}
                  actions={actions}
                />
              ))}
            </ul>
          )}
          {filtering && archived.length > 0 && (
            <Shelf sessions={archived} openId={openId} actions={actions} />
          )}
        </section>
      </div>
    </SubagentsBySession>
  )
}

/**
 * Why the Rail lists nothing, and what to do: no Sessions yet, none the
 * filter matches, or only archived ones, which a filter finds.
 */
function RailEmpty({
  query,
  sessions,
  found,
  listed,
}: {
  query: string | null
  sessions: number
  found: number
  listed: number
}) {
  const text =
    sessions === 0
      ? "No Projects yet. Start a Session to add one."
      : query !== null && found === 0
        ? `No Sessions match “${query.trim()}”.`
        : query === null && listed === 0
          ? "Every Session is archived. Filter the Rail to find one."
          : null
  if (!text) return null
  return (
    <p data-rail-empty className="px-4 py-2 text-small text-muted-foreground">
      {text}
    </p>
  )
}

function PinnedSessions({
  sessions,
  openId,
  actions,
}: {
  sessions: SessionSummary[]
  openId: string | undefined
  actions: SessionActions
}) {
  if (sessions.length === 0) return null
  return (
    <section
      data-pinned
      aria-labelledby="rail-pinned"
      className="flex flex-col"
    >
      <h2
        id="rail-pinned"
        className={cn("flex h-8 items-center gap-2 px-4", HEADING)}
      >
        Pinned <span>{sessions.length}</span>
      </h2>
      <ul className="flex flex-col px-2">
        {sessions.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            selected={session.id === openId}
            actions={actions}
          />
        ))}
      </ul>
    </section>
  )
}

/** The filter's field: Escape or the clear button stops filtering. */
function Filter({
  query,
  onChange,
}: {
  query: string
  onChange: (query: string | null) => void
}) {
  const field = useRef<HTMLInputElement>(null)
  // A person opened the filter to type in it.
  useEffect(() => field.current?.focus(), [])
  return (
    <div className="mx-2 mb-2 flex h-8 items-center gap-2 border border-ink pl-2">
      <SearchIcon className="size-4 shrink-0 text-graphite" aria-hidden />
      <Input
        aria-label="Filter text"
        placeholder="Filter Sessions"
        ref={field}
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onChange(null)}
        className="h-full border-0 px-0 text-small hover:border-0 focus-visible:outline-none"
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Clear the filter"
        className="size-6 shrink-0"
        onClick={() => onChange(null)}
      >
        <XIcon />
      </Button>
    </div>
  )
}

/** The archived Sessions a filter found, folded until a person opens them. */
function Shelf({
  sessions,
  openId,
  actions,
}: {
  sessions: SessionSummary[]
  openId: string | undefined
  actions: SessionActions
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mx-2 mt-2 border-t pt-2">
      <Button
        variant="ghost"
        size="sm"
        data-shelf
        aria-expanded={open}
        className="w-full justify-start px-2 text-muted-foreground"
        onClick={() => setOpen(!open)}
      >
        <ChevronRightIcon className={cn(open && "rotate-90")} />
        {sessions.length} archived
      </Button>
      {open && (
        <ul data-shelf-sessions className="flex flex-col">
          {sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              selected={session.id === openId}
              actions={actions}
              where={nameOf(projectOf(session))}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
