import type { ChangedFile, FileDiff } from "@workbench/host-api"
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DiffView,
  DiffViewContent,
  DiffViewControls,
  DiffViewHeader,
  DiffViewStat,
  DiffViewToolbar,
} from "@/components/ui/diff-view"
import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"

const STATUS_BADGE: Record<
  ChangedFile["status"],
  { letter: string; tone: string }
> = {
  modified: { letter: "M", tone: "text-muted-foreground" },
  added: { letter: "A", tone: "text-celadon" },
  deleted: { letter: "D", tone: "text-destructive" },
  renamed: { letter: "R", tone: "text-indigo" },
  untracked: { letter: "?", tone: "text-celadon" },
}

/**
 * One changed file in the Changes View: status badge, path, per-file
 * Stage / Unstage / Discard actions, and a collapsible Blade Instruments UI
 * DiffView loaded on demand.
 */
export function FileDiffCard({
  project,
  file,
  busy,
  revision,
  onStage,
  onUnstage,
  onDiscard,
}: {
  project: string
  file: ChangedFile
  busy: boolean
  revision: number
  onStage: (path: string) => void
  onUnstage: (path: string) => void
  onDiscard: (path: string) => void
}) {
  const host = useHost()
  const [open, setOpen] = useState(true)
  const [diff, setDiff] = useState<FileDiff | null>(null)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!open) return
    let cancelled = false
    host
      .readFileDiff(project, file.path, file.staged)
      .then((loaded) => {
        if (!cancelled) {
          setDiff(loaded)
          setError(undefined)
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [host, project, file.path, file.staged, open, revision])

  const badge = STATUS_BADGE[file.status]
  return (
    <div
      data-changed-file={file.path}
      data-staged={file.staged ? "true" : "false"}
      className="border-b"
    >
      <div className="flex flex-wrap items-center gap-2 bg-background px-3 py-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left font-mono text-small"
        >
          {open ? (
            <ChevronDownIcon
              aria-hidden
              className="size-3 shrink-0 text-muted-foreground"
            />
          ) : (
            <ChevronRightIcon
              aria-hidden
              className="size-3 shrink-0 text-muted-foreground"
            />
          )}
          <span className={cn("w-3 shrink-0 text-center", badge.tone)}>
            {badge.letter}
          </span>
          <span className="truncate">
            {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {file.staged ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              aria-label={`Unstage ${file.path}`}
              onClick={() => onUnstage(file.path)}
              className="h-6 px-2 text-small"
            >
              Unstage
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={`Stage ${file.path}`}
                onClick={() => onStage(file.path)}
                className="h-6 px-2 text-small"
              >
                Stage
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                aria-label={`Discard ${file.path}`}
                onClick={() => onDiscard(file.path)}
                className="h-6 px-2 text-small text-destructive"
              >
                Discard
              </Button>
            </>
          )}
        </div>
      </div>

      {open ? (
        <div className="border-t">
          {error ? (
            <p className="px-3 py-2 text-small text-destructive">{error}</p>
          ) : diff?.binary ? (
            <p className="bg-paper-well px-3 py-2 text-small text-muted-foreground">
              Binary file
            </p>
          ) : diff ? (
            <DiffView
              oldText={diff.oldText}
              newText={diff.newText}
              oldPath={file.oldPath}
              path={file.path}
              defaultView="unified"
            >
              <DiffViewHeader>
                <DiffViewStat />
                <DiffViewToolbar>
                  <DiffViewControls />
                </DiffViewToolbar>
              </DiffViewHeader>
              <DiffViewContent />
            </DiffView>
          ) : (
            <p className="px-3 py-2 text-small text-muted-foreground">
              Loading diff…
            </p>
          )}
        </div>
      ) : null}
    </div>
  )
}
