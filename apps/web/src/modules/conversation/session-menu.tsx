import { useNavigate } from "@tanstack/react-router"
import type { SessionSummary, Status } from "@workbench/host-api"
import {
  CopyPlusIcon,
  DownloadIcon,
  EllipsisIcon,
  GitForkIcon,
  PencilIcon,
} from "lucide-react"
import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useHost, useSessions } from "@/modules/connection"

import { downloadHtml } from "./rework-handoff"

const labelOf = (session: SessionSummary) => session.name || "Untitled Session"

/**
 * The Document's Session menu (`⋯`) in the footer strip: Rename, Forks
 * (parent and child Sessions), Clone, and Export as HTML.
 */
export function SessionMenu({
  sessionId,
  status,
}: {
  sessionId: string
  status: Status
}) {
  const host = useHost()
  const navigate = useNavigate()
  const sessions = useSessions()
  const [renaming, setRenaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const current = sessions.find((s) => s.id === sessionId)
  const parent = current?.forkedFrom
    ? sessions.find((s) => s.id === current.forkedFrom)
    : undefined
  const children = sessions.filter((s) => s.forkedFrom === sessionId)
  const hasForks = Boolean(parent) || children.length > 0
  const working = status !== "idle"

  const openSession = (id: string) =>
    void navigate({ to: "/sessions/$id", params: { id } })

  /** Run `action`, and say what failed beside the menu if it does. */
  const act = async (failed: string, action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (reason) {
      setError(`${failed}: ${(reason as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const clone = () =>
    act("Couldn't clone", async () => {
      if (working) return
      openSession(await host.cloneSession(sessionId))
    })

  const exportHtml = () =>
    act("Couldn't export", async () => {
      const { filename, html } = await host.exportSession(sessionId)
      downloadHtml(filename, html)
    })

  return (
    <div className="flex min-w-0 items-center gap-2">
      {error && (
        <p
          role="alert"
          className="min-w-0 text-small text-destructive wrap-anywhere"
        >
          {error}
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            data-session-menu
            aria-label="Session menu"
            title="Session menu"
            className="text-graphite"
          >
            <EllipsisIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="w-64">
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            <PencilIcon />
            <span>Rename…</span>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <GitForkIcon />
              <span>Forks</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-64">
              {hasForks ? (
                <>
                  {parent && (
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="font-pixel text-pixel-label text-graphite uppercase">
                        Forked from
                      </DropdownMenuLabel>
                      <DropdownMenuItem onSelect={() => openSession(parent.id)}>
                        <span className="truncate">{labelOf(parent)}</span>
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  )}
                  {parent && children.length > 0 && <DropdownMenuSeparator />}
                  {children.length > 0 && (
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="font-pixel text-pixel-label text-graphite uppercase">
                        Forked off this
                      </DropdownMenuLabel>
                      {children.map((child) => (
                        <DropdownMenuItem
                          key={child.id}
                          onSelect={() => openSession(child.id)}
                        >
                          <span className="truncate">{labelOf(child)}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  )}
                </>
              ) : (
                <p className="px-3 py-2 text-small text-muted-foreground">
                  No forks yet. Editing, retrying, forking, or cloning a Session
                  keeps the original here.
                </p>
              )}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem
            disabled={working || busy}
            title={working ? "Wait for the Run to finish" : undefined}
            onSelect={() => void clone()}
          >
            <CopyPlusIcon />
            <div className="flex min-w-0 flex-col">
              <span>Clone</span>
              <span className="text-small text-muted-foreground">
                Continue in a copy; this Session stays as it is
              </span>
            </div>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={busy} onSelect={() => void exportHtml()}>
            <DownloadIcon />
            <div className="flex min-w-0 flex-col">
              <span>Export as HTML</span>
              <span className="text-small text-muted-foreground">
                Download this conversation as one file
              </span>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {renaming && (
        <RenameDialog
          initial={current?.name ?? ""}
          onClose={() => setRenaming(false)}
          onSave={async (name) => {
            await host.renameSession(sessionId, name)
            setRenaming(false)
          }}
        />
      )}
    </div>
  )
}

function RenameDialog({
  initial,
  onClose,
  onSave,
}: {
  initial: string
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || saving) return
    setSaving(true)
    setError(undefined)
    try {
      await onSave(trimmed)
    } catch (failed) {
      const reason = failed instanceof Error ? failed.message : ""
      setError(reason ? `Couldn’t rename it: ${reason}` : "")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Rename Session</DialogTitle>
          </DialogHeader>
          <Input
            aria-label="Session name"
            value={name}
            aria-invalid={error !== undefined || undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {error !== undefined && (
            <p
              role="alert"
              className="text-small text-destructive wrap-anywhere"
            >
              {error || "Couldn’t rename it. Try again."}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || saving}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
