import { useLocation } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import type { ExtensionInfo } from "@workbench/host-api"

import { Switch } from "@/components/ui/switch"
import { useHost, useLinkStatus, useSessions } from "@/modules/connection"

export function ExtensionsSection() {
  const sessions = useSessions()
  const pathname = useLocation({ select: (location) => location.pathname })
  const projects = [
    ...new Set(sessions.map((session) => session.project)),
  ].sort()
  const active = sessions.find(
    (session) => pathname === `/sessions/${session.id}`
  )?.project
  const [chosen, choose] = useState<string>()
  const project =
    (chosen && projects.includes(chosen) ? chosen : active) ?? projects[0]
  if (!project)
    return (
      <p className="text-small text-graphite">
        Open a Project to manage Extensions.
      </p>
    )
  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3 text-small text-graphite">
        Project
        <select
          className="min-w-0 max-w-full border border-rule bg-paper-well px-2 py-1 font-mono text-xs text-ink"
          value={project}
          onChange={(event) => choose(event.target.value)}
        >
          {projects.map((path) => (
            <option key={path} value={path}>
              {path}
            </option>
          ))}
        </select>
      </label>
      <ExtensionChoices key={project} project={project} />
    </div>
  )
}

function ExtensionChoices({ project }: { project: string }) {
  const host = useHost()
  const status = useLinkStatus()
  const [listed, setListed] = useState<ExtensionInfo[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (status !== "open") return
    let active = true
    let version = 0
    const refresh = () => {
      const request = ++version
      void host.listExtensions(project).then(
        (extensions) => active && request === version && setListed(extensions),
        (reason: Error) =>
          active && request === version && setError(reason.message)
      )
    }
    const stop = host.onExtensionsChanged((path, extensions) => {
      // Another path may be a Worktree of this Project.
      if (path !== project) return refresh()
      version++
      setListed(extensions)
    })
    refresh()
    return () => {
      active = false
      stop()
    }
  }, [host, project, status])

  async function setEnabled(id: string, enabled: boolean) {
    setBusy(true)
    setError(undefined)
    try {
      setListed(await host.setExtensionEnabled(project, id, enabled))
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not change the Extension."
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {listed?.map((extension) => (
        <div
          key={extension.id}
          className="flex items-start justify-between gap-4 border border-rule p-4"
          data-extension={extension.id}
        >
          <div className="min-w-0">
            <p className="text-small font-medium text-ink">{extension.name}</p>
            <p className="text-xs text-graphite">{extension.description}</p>
            <p className="mt-2 font-mono text-xs text-graphite">
              {extension.views
                .map((view) => `View: ${view.label}`)
                .concat(extension.tools.map((tool) => `Tool: ${tool}`))
                .join(" · ")}
            </p>
          </div>
          <Switch
            aria-label={extension.name}
            checked={extension.enabled}
            disabled={busy || status !== "open"}
            onCheckedChange={(enabled) =>
              void setEnabled(extension.id, enabled)
            }
          />
        </div>
      ))}
      {!listed && !error && (
        <p className="text-xs text-graphite">Loading Extensions…</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-vermilion">
          {error}
        </p>
      )}
    </>
  )
}
