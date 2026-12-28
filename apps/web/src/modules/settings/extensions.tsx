import { useLocation } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import type { ExtensionInfo } from "@workbench/host-api"

import { Switch } from "@/components/ui/switch"
import { useHost, useLinkStatus, useSessions } from "@/modules/connection"

import { ExtensionSettings } from "./extension-settings"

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
      <p className="text-small text-muted-foreground">
        Open a Project to manage Extensions.
      </p>
    )
  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-wrap items-center justify-between gap-2 text-small text-muted-foreground">
        Project
        {/* Each by its folder's name, which a long path would truncate away. */}
        <select
          title={project}
          className="h-8 min-w-0 max-w-full border border-graphite bg-background px-2 font-mono text-small text-foreground outline-offset-2 hover:border-ink focus-visible:outline focus-visible:outline-ring"
          value={project}
          onChange={(event) => choose(event.target.value)}
        >
          {projects.map((path) => (
            <option key={path} value={path} title={path}>
              {folderName(path)}
            </option>
          ))}
        </select>
      </label>
      <ul aria-label="Extensions" className="border-t border-rule">
        <ExtensionChoices key={project} project={project} />
      </ul>
    </div>
  )
}

const folderName = (path: string) =>
  path
    .replace(/[/\\]+$/, "")
    .split(/[/\\]/)
    .pop() || path

function ExtensionChoices({ project }: { project: string }) {
  const host = useHost()
  const status = useLinkStatus()
  const [listed, setListed] = useState<ExtensionInfo[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const offline = status === "lost" || status === "closed"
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
        (reason instanceof Error && reason.message) ||
          "Couldn’t change the Extension. Try again."
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {listed?.map((extension) => (
        <li
          key={extension.id}
          className="flex items-start justify-between gap-4 border-b border-rule py-3"
          data-extension={extension.id}
        >
          <div className="min-w-0 flex-1">
            <p className="text-small font-medium text-foreground">
              {extension.name}
            </p>
            <p className="text-small text-muted-foreground">
              {extension.description}
            </p>
            <p className="mt-2 font-mono text-xs text-muted-foreground">
              {extension.views
                .map((view) => `View: ${view.label}`)
                .concat(extension.tools.map((tool) => `Tool: ${tool}`))
                .join(" · ")}
            </p>
            <ExtensionSettings
              project={project}
              extension={extension}
              onListed={setListed}
            />
          </div>
          <Switch
            aria-label={extension.name}
            checked={extension.enabled}
            disabled={busy || status !== "open"}
            onCheckedChange={(enabled) =>
              void setEnabled(extension.id, enabled)
            }
          />
        </li>
      ))}
      {offline ? (
        <li role="status" className="py-3 text-small text-muted-foreground">
          {listed
            ? "Can’t reach the Host. Change these once it’s back."
            : "Can’t reach the Host. Extensions show here once it’s back."}
        </li>
      ) : (
        !listed &&
        !error && (
          <li role="status" className="py-3 text-small text-muted-foreground">
            Loading Extensions…
          </li>
        )
      )}
      {error && (
        <li role="alert" className="py-3 text-small text-destructive">
          {error}
        </li>
      )}
    </>
  )
}
