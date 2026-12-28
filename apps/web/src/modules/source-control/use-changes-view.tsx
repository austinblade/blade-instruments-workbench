import type { FinishReport, RepoChanges, Status } from "@workbench/host-api"
import { FileDiffIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { useHost } from "@/modules/connection"
import { useCanvasView, type CanvasView } from "@/modules/workbench"

import { ChangesView } from "./changes-view"

/**
 * Loads a Session's git Changes and Finish report, refreshes whenever a Run
 * settles or its Worktree's `branch` is renamed, and registers the "Changes" View in the Canvas when the Session's
 * Project is a git repository.
 */
export function useChangesView(
  project: string | undefined,
  status: Status,
  branch?: string
) {
  const host = useHost()
  const [changes, setChanges] = useState<RepoChanges | null>(null)
  const [finish, setFinish] = useState<FinishReport | null>(null)
  const [revision, setRevision] = useState(0)
  const prevStatus = useRef<Status>(status)

  const refresh = useCallback(async () => {
    if (!project) return
    try {
      const next = await host.readChanges(project)
      setChanges(next)
      if (next.repo) {
        const report = await host.readFinishReport(project).catch(() => null)
        setFinish(report)
      } else {
        setFinish(null)
      }
      setRevision((r) => r + 1)
    } catch {
      setChanges(null)
      setFinish(null)
    }
  }, [host, project])

  useEffect(() => {
    setChanges(null)
    setFinish(null)
    if (project) void refresh()
  }, [project, refresh])

  useEffect(() => {
    const wasWorking = prevStatus.current === "working"
    prevStatus.current = status
    if (wasWorking && status === "idle") {
      void refresh()
    }
  }, [status, refresh])

  const shownBranch = useRef(branch)
  useEffect(() => {
    if (shownBranch.current === branch) return
    shownBranch.current = branch
    void refresh()
  }, [branch, refresh])

  const count = changes ? changes.staged.length + changes.unstaged.length : 0

  const view: CanvasView | null = useMemo(() => {
    if (!project || !changes?.repo) return null
    return {
      id: "changes",
      label: "Changes",
      icon: <FileDiffIcon className="size-4" />,
      badge: count > 0 ? count : undefined,
      badgeLabel:
        count > 0
          ? `${count} uncommitted ${count === 1 ? "file" : "files"}`
          : undefined,
      content: (
        <ChangesView
          project={project}
          changes={changes}
          finish={finish}
          revision={revision}
          onChanges={(next) => {
            setChanges(next)
            setRevision((r) => r + 1)
          }}
          onRefresh={refresh}
        />
      ),
    }
  }, [project, changes, finish, revision, count, refresh])

  useCanvasView(view)
}
