import type {
  FinishReport,
  MergeOutcome,
  RepoChanges,
} from "@workbench/host-api"
import { GitBranchIcon, RefreshCwIcon } from "lucide-react"
import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { useHost } from "@/modules/connection"
import {
  setAskBeforeDiscarding,
  useAskBeforeDiscarding,
} from "@/modules/settings"

import { BaseBranchChip } from "./base-branch-chip"
import { BulkBar, CleanState, CommitBox, FileSection } from "./changes-sections"
import { DiscardDialog, type Discarding } from "./discard-dialog"
import { FinishDialog } from "./finish-dialog"

const FINISHABLE = new Set(["ready", "blocked", "unresolved", "merged"])
/** A list this short opens every diff; a longer one opens only its first. */
const OPEN_ALL = 3

/**
 * The Changes View rendered inside the Canvas: branch & editable Base Branch
 * bar, staged/unstaged file diffs with per-file and bulk actions, Commit box
 * with hook output, and Finish dialog.
 */
export function ChangesView({
  project,
  changes,
  finish,
  revision,
  onChanges,
  onRefresh,
}: {
  project: string
  changes: RepoChanges
  finish: FinishReport | null
  revision: number
  onChanges: (next: RepoChanges) => void
  onRefresh: () => Promise<void>
}) {
  const host = useHost()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [commitError, setCommitError] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [finishOpen, setFinishOpen] = useState(false)
  const [merging, setMerging] = useState(false)
  const [mergeOutcome, setMergeOutcome] = useState<MergeOutcome | null>(null)
  const ask = useAskBeforeDiscarding()
  const [discarding, setDiscarding] = useState<Discarding | null>(null)

  const totalFiles = changes.staged.length + changes.unstaged.length
  const showFinish = finish !== null && FINISHABLE.has(finish.verdict)
  const openAll = totalFiles <= OPEN_ALL
  const openStaged = openAll ? changes.staged.length : 1
  const openUnstaged = openAll
    ? changes.unstaged.length
    : changes.staged.length === 0
      ? 1
      : 0

  const runMutation = async (fn: () => Promise<RepoChanges>) => {
    setBusy(true)
    setActionError(undefined)
    try {
      const next = await fn()
      onChanges(next)
      await onRefresh()
    } catch (err) {
      setActionError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Discard all is every unstaged file: the Host's empty list.
  const discard = (what: Discarding) =>
    void runMutation(() =>
      host.discardFiles(project, what.kind === "file" ? [what.file.path] : [])
    )

  /** Ask first, unless I've said not to. */
  const askToDiscard = (what: Discarding) =>
    ask ? setDiscarding(what) : discard(what)

  const discardFile = (path: string) => {
    const file = [...changes.unstaged, ...changes.staged].find(
      (f) => f.path === path
    )
    if (file) askToDiscard({ kind: "file", file })
  }

  const onCommit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || changes.staged.length === 0 || !message.trim()) return
    setBusy(true)
    setCommitError(undefined)
    try {
      const result = await host.commitChanges(project, message)
      if (result.ok) {
        setMessage("")
        await onRefresh()
      } else {
        setCommitError(result.error)
      }
    } catch (err) {
      setCommitError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onSaveBase = async (branch: string | null) => {
    setBusy(true)
    try {
      await host.setBaseBranch(project, branch)
      await onRefresh()
    } finally {
      setBusy(false)
    }
  }

  const openFinish = () => {
    setMergeOutcome(null)
    setFinishOpen(true)
    void onRefresh()
  }

  const onMerge = async () => {
    setMerging(true)
    try {
      const result = await host.mergeWorktree(project)
      setMergeOutcome(result)
      await onRefresh()
    } finally {
      setMerging(false)
    }
  }

  return (
    <div
      data-changes-view
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
    >
      <ChangesHeader
        branch={changes.branch ?? "detached"}
        finish={finish}
        showFinish={showFinish && totalFiles > 0}
        busy={busy}
        onSaveBase={onSaveBase}
        onRefresh={() => void onRefresh()}
        onOpenFinish={openFinish}
      />

      {actionError ? (
        <p
          role="alert"
          className="border-b border-destructive bg-destructive/10 px-3 py-2 text-small text-destructive"
        >
          {actionError}
        </p>
      ) : null}

      {totalFiles === 0 ? (
        <CleanState
          finish={finish}
          showFinish={showFinish}
          onOpenFinish={openFinish}
        />
      ) : (
        <>
          <BulkBar
            stagedCount={changes.staged.length}
            unstagedCount={changes.unstaged.length}
            busy={busy}
            onStageAll={() =>
              void runMutation(() => host.stageFiles(project, []))
            }
            onUnstageAll={() =>
              void runMutation(() => host.unstageFiles(project, []))
            }
            onDiscardAll={() =>
              askToDiscard({ kind: "all", files: changes.unstaged })
            }
          />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <FileSection
              label="Staged"
              project={project}
              files={changes.staged}
              openFirst={openStaged}
              busy={busy}
              revision={revision}
              onStage={(p) =>
                void runMutation(() => host.stageFiles(project, [p]))
              }
              onUnstage={(p) =>
                void runMutation(() => host.unstageFiles(project, [p]))
              }
              onDiscard={discardFile}
            />
            <FileSection
              label="Unstaged"
              project={project}
              files={changes.unstaged}
              openFirst={openUnstaged}
              busy={busy}
              revision={revision}
              onStage={(p) =>
                void runMutation(() => host.stageFiles(project, [p]))
              }
              onUnstage={(p) =>
                void runMutation(() => host.unstageFiles(project, [p]))
              }
              onDiscard={discardFile}
            />
          </div>
          <CommitBox
            stagedCount={changes.staged.length}
            message={message}
            error={commitError}
            busy={busy}
            onMessageChange={(next) => {
              setMessage(next)
              if (commitError) setCommitError(undefined)
            }}
            onSubmit={onCommit}
          />
        </>
      )}

      <DiscardDialog
        discarding={discarding}
        onDiscard={(dontAsk) => {
          if (dontAsk) setAskBeforeDiscarding(false)
          if (discarding) discard(discarding)
        }}
        onClose={() => setDiscarding(null)}
      />
      <FinishDialog
        open={finishOpen}
        onOpenChange={setFinishOpen}
        report={finish}
        outcome={mergeOutcome}
        merging={merging}
        onMerge={() => void onMerge()}
      />
    </div>
  )
}

function ChangesHeader({
  branch,
  finish,
  showFinish,
  busy,
  onSaveBase,
  onRefresh,
  onOpenFinish,
}: {
  branch: string
  finish: FinishReport | null
  showFinish: boolean
  busy: boolean
  onSaveBase: (branch: string | null) => Promise<void>
  onRefresh: () => void
  onOpenFinish: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <span
        data-changes-branch={branch}
        className="inline-flex h-7 items-center gap-1 border bg-paper-well px-2 font-mono text-small"
      >
        <GitBranchIcon aria-hidden className="size-3 shrink-0" />
        <span className="truncate">{branch}</span>
      </span>
      <BaseBranchChip
        base={finish?.base ?? null}
        busy={busy}
        onSave={onSaveBase}
      />
      <span className="flex-1" />
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="Refresh Changes"
        disabled={busy}
        onClick={onRefresh}
        className="h-7 w-7"
      >
        <RefreshCwIcon aria-hidden className="size-3" />
      </Button>
      {showFinish ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={onOpenFinish}
          className="h-7 px-2 text-small"
        >
          Finish
        </Button>
      ) : null}
    </div>
  )
}
