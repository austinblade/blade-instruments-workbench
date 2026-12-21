import type {
  FinishBlocker,
  FinishReport,
  MergeOutcome,
} from "@workbench/host-api"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const BLOCKER_COPY: Record<FinishBlocker, string> = {
  uncommitted: "Commit or discard uncommitted Changes before merging.",
  "receiving-dirty": "The receiving tree has uncommitted Changes.",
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
      <DialogContent className="max-w-dialog">
        <DialogHeader>
          <DialogTitle>Finish Worktree</DialogTitle>
          <DialogDescription>
            Merge this Worktree back into its Base Branch in the receiving tree.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 text-small">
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
      : `${report.ahead} ahead · ${report.behind} behind`
  return (
    <div className="grid border-t">
      <Row label="Worktree branch" value={report.branch ?? "detached"} mono />
      <Row label="Base Branch" value={report.base.branch ?? "unset"} mono />
      <Row label="Status" value={status} />
      {report.receiving ? (
        <Row
          label="Receiving tree"
          value={`${report.receiving.path} (${report.receiving.clean ? "clean" : "dirty"})`}
          mono
        />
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

function Row({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className={mono ? "truncate font-mono" : "truncate"}>{value}</span>
    </div>
  )
}
