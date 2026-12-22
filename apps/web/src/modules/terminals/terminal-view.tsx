import type { TerminalSummary } from "@workbench/host-api"
import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { useHost } from "@/modules/connection"

import { TerminalScreen } from "./terminal-screen"
import { TerminalTabs } from "./terminal-tabs"

/**
 * The Canvas Terminal View: a compact strip of open shells for the active
 * Project, each backed by a Host Terminal that survives closing the Canvas.
 */
export function TerminalView({ project }: { project: string }) {
  const host = useHost()
  const [terminals, setTerminals] = useState<TerminalSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const openingRef = useRef(false)

  const openShell = useCallback(async () => {
    try {
      setError(null)
      const created = await host.openTerminal(project)
      setTerminals((prev) => [...prev, created])
      setActiveId(created.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [host, project])

  useEffect(() => {
    let cancelled = false
    openingRef.current = false
    setTerminals([])
    setActiveId(null)
    setError(null)

    void host
      .listTerminals(project)
      .then(async (existing) => {
        if (cancelled) return
        if (existing.length > 0) {
          setTerminals(existing)
          setActiveId(existing[0]!.id)
          return
        }
        if (openingRef.current) return
        openingRef.current = true
        const created = await host.openTerminal(project)
        if (cancelled) return
        setTerminals([created])
        setActiveId(created.id)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err))
        }
      })

    return () => {
      cancelled = true
    }
  }, [host, project])

  const handleClose = useCallback(
    async (id: string) => {
      await host.closeTerminal(id).catch(() => {})
      setTerminals((prev) => {
        const idx = prev.findIndex((t) => t.id === id)
        const next = prev.filter((t) => t.id !== id)
        setActiveId((current) => {
          if (current !== id) return current
          const neighbour = next[idx] ?? next[idx - 1] ?? null
          return neighbour?.id ?? null
        })
        return next
      })
    },
    [host]
  )

  const handleExited = useCallback((id: string, code: number | null) => {
    setTerminals((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, status: "exited", exitCode: code } : t
      )
    )
  }, [])

  const handleRestart = useCallback(
    async (id: string) => {
      try {
        const created = await host.openTerminal(project)
        await host.closeTerminal(id).catch(() => {})
        setTerminals((prev) => prev.map((t) => (t.id === id ? created : t)))
        setActiveId(created.id)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    },
    [host, project]
  )

  const handleRename = useCallback(
    async (id: string, title: string) => {
      try {
        const updated = await host.renameTerminal(id, title)
        setTerminals((prev) => prev.map((t) => (t.id === id ? updated : t)))
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    },
    [host]
  )

  const handleReorder = useCallback(
    async (ids: string[]) => {
      setTerminals((prev) => {
        const byId = new Map(prev.map((t) => [t.id, t]))
        const reordered: TerminalSummary[] = []
        for (const id of ids) {
          const item = byId.get(id)
          if (item) reordered.push(item)
        }
        for (const item of prev) {
          if (!ids.includes(item.id)) reordered.push(item)
        }
        return reordered
      })
      try {
        const synced = await host.reorderTerminals(project, ids)
        setTerminals(synced)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    },
    [host, project]
  )

  return (
    <div data-terminal-view className="flex h-full min-h-0 flex-col bg-paper">
      <TerminalTabs
        terminals={terminals}
        activeId={activeId}
        onSelect={setActiveId}
        onOpen={() => void openShell()}
        onClose={(id) => void handleClose(id)}
        onRestart={(id) => void handleRestart(id)}
        onRename={(id, title) => void handleRename(id, title)}
        onReorder={(ids) => void handleReorder(ids)}
      />

      {error && (
        <div
          role="alert"
          className="border-b border-rule px-3 py-2 text-xs text-vermilion"
        >
          {error}
        </div>
      )}

      <div className="relative min-h-0 flex-1 bg-paper-well">
        {terminals.map((term) => (
          <TerminalScreen
            key={term.id}
            terminal={term}
            active={term.id === activeId}
            onExited={handleExited}
            onRestart={(id) => void handleRestart(id)}
          />
        ))}
        {terminals.length === 0 && !error && (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
            <p className="text-small text-muted-foreground">
              No Terminals open.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openShell()}
            >
              New Terminal
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
