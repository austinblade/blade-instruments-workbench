import type { Event } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"

/** What the listing use cases need from the rest of the sessions context. */
export type ListingNeeds = {
  find(id: string): Session
  /** Every Session on the Host. */
  all(): Session[]
  record(session: Session, event: Event): void
  /** Stop a Session's Run, if one is going. */
  stop(id: string): Promise<unknown>
  /** Delete a Session from the Host for good, its Agent with it. */
  drop(session: Session): Promise<void>
}

/**
 * How a person keeps their Sessions: name, pin, archive and delete them,
 * one at a time or a Project's at once. Each change but a deletion is an
 * Event, so it is kept as the Session is and every Client hears it.
 */
export function createListing({ find, all, record, stop, drop }: ListingNeeds) {
  const inProject = (project: string) =>
    all().filter((session) => session.isIn(project))

  const archive = async (session: Session) => {
    if (session.archived) return
    await stop(session.id)
    if (session.pinned) record(session, { type: "pinned", pinned: false })
    record(session, { type: "archived", archived: true })
  }

  return {
    /** Name a Session. Its first Prompt no longer names it. */
    rename(id: string, name: string) {
      record(find(id), { type: "renamed", name: name.trim() })
    },

    pin(id: string, pinned: boolean) {
      const session = find(id)
      if (session.pinned !== pinned) record(session, { type: "pinned", pinned })
    },

    /** Archive a Session, stopping its Run and unpinning it; or restore it. */
    async archive(id: string, archived: boolean) {
      const session = find(id)
      if (archived) return archive(session)
      if (session.archived) record(session, { type: "archived", archived })
    },

    /** A person read a Session: what it finished is no longer unread. */
    read(id: string) {
      const session = find(id)
      if (session.unread) record(session, { type: "read" })
    },

    /** Delete a Session for good, stopping its Agent. */
    delete(id: string) {
      return drop(find(id))
    },

    /** Archive every Session in a Project, its Worktrees' too. */
    async archiveProject(project: string) {
      for (const session of inProject(project)) await archive(session)
    },

    /**
     * Delete every Session in a Project, its Worktrees' too. No folder is
     * ever touched.
     */
    async deleteProject(project: string) {
      for (const session of inProject(project)) await drop(session)
    },
  }
}
