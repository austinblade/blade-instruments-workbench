import type { ChangedFile, FinishReport } from "@workbench/host-api"
import type { FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

import { FileDiffCard } from "./file-diff-card"

export function CleanState({
  finish,
  showFinish,
  onOpenFinish,
}: {
  finish: FinishReport | null
  showFinish: boolean
  onOpenFinish: () => void
}) {
  const aheadCopy =
    finish && finish.ahead > 0 && finish.base.branch
      ? `Every change is in a commit — ${finish.ahead} ${finish.ahead === 1 ? "commit" : "commits"} ahead of ${finish.base.branch}.`
      : "Working tree is clean."
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
      <p className="text-body font-medium">Nothing uncommitted</p>
      <p className="text-small text-muted-foreground">{aheadCopy}</p>
      {showFinish ? (
        <Button type="button" size="sm" onClick={onOpenFinish} className="mt-2">
          {finish?.base.branch ? `Finish → ${finish.base.branch}` : "Finish"}
        </Button>
      ) : null}
    </div>
  )
}

export function BulkBar({
  stagedCount,
  unstagedCount,
  busy,
  onStageAll,
  onUnstageAll,
  onDiscardAll,
}: {
  stagedCount: number
  unstagedCount: number
  busy: boolean
  onStageAll: () => void
  onUnstageAll: () => void
  onDiscardAll: () => void
}) {
  const total = stagedCount + unstagedCount
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-paper-well px-3 py-1 text-small text-muted-foreground">
      <span>
        {total} {total === 1 ? "file" : "files"}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {unstagedCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onStageAll}
            className="h-6 px-2 text-small"
          >
            Stage all
          </Button>
        ) : null}
        {stagedCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onUnstageAll}
            className="h-6 px-2 text-small"
          >
            Unstage all
          </Button>
        ) : null}
        {unstagedCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onDiscardAll}
            className="h-6 px-2 text-small text-destructive"
          >
            Discard all
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function FileSection({
  label,
  project,
  files,
  openFirst,
  busy,
  revision,
  onStage,
  onUnstage,
  onDiscard,
}: {
  label: "Staged" | "Unstaged"
  project: string
  files: readonly ChangedFile[]
  /** How many of this section's files start with their diff open. */
  openFirst: number
  busy: boolean
  revision: number
  onStage: (path: string) => void
  onUnstage: (path: string) => void
  onDiscard: (path: string) => void
}) {
  if (files.length === 0) return null
  return (
    <section aria-label={label}>
      <div className="flex items-center justify-between border-b bg-paper-well px-3 py-1 font-mono text-pixel-label text-muted-foreground uppercase">
        <span>
          {label} ({files.length})
        </span>
      </div>
      {files.map((file, index) => (
        <FileDiffCard
          key={`${label}:${file.path}`}
          project={project}
          file={file}
          defaultOpen={index < openFirst}
          busy={busy}
          revision={revision}
          onStage={onStage}
          onUnstage={onUnstage}
          onDiscard={onDiscard}
        />
      ))}
    </section>
  )
}

export function CommitBox({
  stagedCount,
  message,
  error,
  busy,
  onMessageChange,
  onSubmit,
}: {
  stagedCount: number
  message: string
  error: string | undefined
  busy: boolean
  onMessageChange: (next: string) => void
  onSubmit: (event: FormEvent) => Promise<void>
}) {
  return (
    <form
      aria-label="Commit"
      onSubmit={(event) => void onSubmit(event)}
      className="grid shrink-0 gap-2 border-t bg-paper-well p-3"
    >
      {error ? (
        <div
          role="alert"
          data-commit-error
          className="grid gap-1 border border-destructive bg-destructive/10 p-2 text-small text-destructive"
        >
          <p>Git refused the commit. Fix what it reports and commit again.</p>
          <pre className="overflow-x-auto font-mono text-small whitespace-pre-wrap">
            {error}
          </pre>
        </div>
      ) : null}
      <Textarea
        aria-label="Commit message"
        placeholder="Commit message"
        rows={2}
        value={message}
        disabled={busy}
        onChange={(event) => onMessageChange(event.target.value)}
        className="min-h-0 resize-none bg-background text-small"
      />
      <div className="flex items-center justify-between gap-2 text-small text-muted-foreground">
        <span>
          {stagedCount} {stagedCount === 1 ? "staged file" : "staged files"} ·
          hooks run on commit
        </span>
        <Button
          type="submit"
          size="sm"
          disabled={busy || stagedCount === 0 || !message.trim()}
        >
          Commit
        </Button>
      </div>
    </form>
  )
}
