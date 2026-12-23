import type {
  FinishBlocker,
  FinishReport,
  MergeOutcome,
} from "@workbench/host-api"

import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const BLOCKER_COPY: Record<FinishBlocker, string> = {
  uncommitted: "Commit or discard uncommitted Changes before merging.",
  "receiving-dirty":
    "The receiving tree has uncommitted Changes. Commit or stash them there first.",
  "receiving-elsewhere":
    "Switch the receiving tree to the Base Branch before merging.",
  "base-nowhere": "No receiving tree is checked out for this repository.",
  "base-missing": "The chosen Base Branch does not exist locally.",
  "not-worktree": "This Session is not running in a linked Worktree.",
  "same-branch": "This Worktree is already on the Base Branch.",
  detached: "HEAD is detached — check out a branch first.",
  unresolved: "Choose a Base Branch before finishing.",
}

/**
 * Dialog that shows whether the current Worktree is ready to merge back into
 * its Base Branch, merges it, or lists conflicting files if aborted.
 */
export function FinishDialog({
  open,
  onOpenChange,
  report,
  outcome,
  merging,
  onMerge,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  report: FinishReport | null
  outcome: MergeOutcome | null
  merging: boolean
  onMerge: () => void
}) {
  const baseName = report?.base.branch ?? "Base Branch"
  const canMerge = report?.verdict === "ready" && !merging
  const showMerge = !outcome?.ok && report?.verdict !== "merged"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-dialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Finish Worktree</DialogTitle>
          <DialogDescription>
            Merge this Worktree back into its Base Branch in the receiving tree.
          </DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 gap-3 text-small">
          <OutcomeBanner outcome={outcome} />
          {report ? <ReportSummary report={report} /> : null}
          {report && !outcome?.ok ? (
            <BlockersList blockers={report.blockers} />
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          {showMerge ? (
            <Button type="button" disabled={!canMerge} onClick={onMerge}>
              {merging ? "Merging…" : `Merge into ${baseName}`}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function OutcomeBanner({ outcome }: { outcome: MergeOutcome | null }) {
  if (!outcome) return null
  if (outcome.ok) {
    return (
      <div
        role="status"
        data-finish-merged
        className="border bg-paper-well p-3 text-foreground"
      >
        Merged into <span className="font-mono">{outcome.mergedInto}</span>
        {outcome.fastForward ? " (fast-forward)." : "."}
      </div>
    )
  }
  const conflicts = outcome.conflicts ?? []
  return (
    <div
      role="alert"
      data-finish-error
      className="grid gap-2 border border-destructive bg-destructive/10 p-3 text-destructive"
    >
      <p className="font-medium">
        {outcome.reason === "conflict"
          ? "Merge aborted — conflicts found:"
          : outcome.error}
      </p>
      {conflicts.length > 0 ? (
        <ul className="list-disc pl-4 font-mono text-small">
          {conflicts.map((file) => (
            <li key={file}>{file}</li>
          ))}
        </ul>
      ) : null}
      {outcome.reason === "conflict" ? (
        <p className="text-muted-foreground">
          The receiving tree was left untouched.
        </p>
      ) : null}
    </div>
  )
}

function ReportSummary({ report }: { report: FinishReport }) {
  const status =
    report.verdict === "merged"
      ? "Already merged"
      : `${commits(report.ahead)} ahead, ${report.behind} behind`
  return (
    <div className="grid min-w-0 border-t">
      <Row label="Worktree branch" value={report.branch ?? "detached"} mono />
      <Row label="Base Branch" value={report.base.branch ?? "unset"} mono />
      <Row label="Status" value={status} />
      {report.receiving ? (
        <Row label="Receiving tree" title={report.receiving.path}>
          <PathValue path={report.receiving.path} />
          <span className="shrink-0 pl-1 text-muted-foreground">
            {report.receiving.clean ? "clean" : "dirty"}
          </span>
        </Row>
      ) : null}
    </div>
  )
}

function BlockersList({ blockers }: { blockers: readonly FinishBlocker[] }) {
  if (blockers.length === 0) return null
  return (
    <ul
      data-finish-blockers
      className="grid gap-1 border border-destructive/40 bg-paper-well p-3 text-destructive"
    >
      {blockers.map((blocker) => (
        <li key={blocker}>{BLOCKER_COPY[blocker]}</li>
      ))}
    </ul>
  )
}

function commits(count: number) {
  return `${count} ${count === 1 ? "commit" : "commits"}`
}

function Row({
  label,
  value,
  title,
  mono = false,
  children,
}: {
  label: string
  value?: string
  title?: string
  mono?: boolean
  children?: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b py-2">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span
        title={title ?? value}
        className={cn(
          "flex min-w-0 justify-end text-right",
          mono && "font-mono"
        )}
      >
        {children ?? <span className="truncate">{value}</span>}
      </span>
    </div>
  )
}

/** A path that gives up its leading folders first, so its last one shows. */
function PathValue({ path }: { path: string }) {
  const cut = path.lastIndexOf("/")
  const folder = cut > 0 ? path.slice(0, cut + 1) : ""
  const name = cut >= 0 ? path.slice(cut + 1) : path
  return (
    <span className="flex min-w-0 font-mono">
      <span className="truncate">{folder}</span>
      <span className="shrink-0">{name}</span>
    </span>
  )
}
