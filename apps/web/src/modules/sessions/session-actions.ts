import { useNavigate, useParams } from "@tanstack/react-router"
import type { SessionSummary } from "@workbench/host-api"

import { useHost, useSessions } from "@/modules/connection"

/**
 * What a person does to their Sessions from the Rail, through the Host. A
 * deletion that takes the open Session leaves for the home Document.
 */
export function useSessionActions() {
  const host = useHost()
  const navigate = useNavigate()
  const sessions = useSessions()
  const { id: openId } = useParams({ strict: false })
  const leaveIf = async (gone: boolean) => {
    if (gone) await navigate({ to: "/" })
  }
  return {
    rename: (session: SessionSummary, name: string) =>
      host.renameSession(session.id, name),
    pin: (session: SessionSummary, pinned: boolean) =>
      host.pinSession(session.id, pinned),
    stop: (session: SessionSummary) => host.stopRun(session.id),
    archive: (session: SessionSummary, archived: boolean) =>
      host.archiveSession(session.id, archived),
    async delete(session: SessionSummary) {
      await host.deleteSession(session.id)
      await leaveIf(session.id === openId)
    },
    archiveProject: (project: string) => host.archiveProject(project),
    async deleteProject(project: string) {
      const open = sessions.find((s) => s.id === openId)
      await host.deleteProject(project)
      await leaveIf(open?.project === project)
    },
  }
}

export type SessionActions = ReturnType<typeof useSessionActions>
