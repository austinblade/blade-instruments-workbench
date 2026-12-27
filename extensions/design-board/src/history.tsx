/*
 * A Design's History beside the board: its steps, the newest first, and
 * the Design as it was after one of them, which the board draws read-only
 * until the person restores it or goes back to now.
 */

import { Bot, History, User, X } from "lucide-react"
import { useEffect, useState } from "react"
import type { ExtensionWebClient } from "@workbench/extension-api"

import type { DesignRecord } from "./design.ts"
import { ask, messageOf } from "./live.ts"
import type { HistoryEntry } from "./protocol.ts"
import { ago } from "./prompts.ts"
import { BUTTON, CARD, IconButton, PRIMARY, cn } from "./ui.tsx"

/** A step being looked at, and the Design as it was just after it. */
export type Viewing = { step: HistoryEntry; record: DesignRecord }

export function HistoryPanel({
  client,
  design,
  revision,
  viewing,
  onView,
  onClose,
}: {
  readonly client: ExtensionWebClient
  readonly design: string
  /** The Design's revision, so the list follows every change. */
  readonly revision: number
  readonly viewing: string | undefined
  /** A step to look at, or none: the newest step is now. */
  readonly onView: (step: HistoryEntry | undefined) => void
  readonly onClose: () => void
}) {
  const [steps, setSteps] = useState<readonly HistoryEntry[]>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    let live = true
    ask(client, "history", { design }).then(
      (result) => live && setSteps(result.steps),
      (reason) => live && setError(messageOf(reason))
    )
    return () => {
      live = false
    }
  }, [client, design, revision])
  const now = steps?.find((s) => !s.undone)?.id
  return (
    <section
      className={`${CARD} absolute top-2 right-2 bottom-2 z-20 flex w-64 flex-col`}
      aria-label="History"
      data-design-history
    >
      <header className="flex items-center gap-2 border-b border-rule py-1 pr-1 pl-3 text-xs font-medium">
        <History className="size-3" aria-hidden />
        History
        <IconButton label="Close History" className="ml-auto" onClick={onClose}>
          <X />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {error && (
          <p role="alert" className="p-3 text-xs text-vermilion">
            {error}
          </p>
        )}
        {steps?.length === 0 && (
          <p className="p-3 text-xs text-graphite">No changes yet.</p>
        )}
        <ol>
          {steps?.map((step) => (
            <Step
              key={step.id}
              step={step}
              current={viewing ? viewing === step.id : step.id === now}
              onClick={() => onView(step.id === now ? undefined : step)}
            />
          ))}
        </ol>
      </div>
    </section>
  )
}

function Step({
  step,
  current,
  onClick,
}: {
  readonly step: HistoryEntry
  readonly current: boolean
  readonly onClick: () => void
}) {
  const Icon = step.author === "agent" ? Bot : User
  return (
    <li>
      <button
        type="button"
        className={cn(
          "flex w-full items-start gap-2 px-3 py-2 text-left text-small hover:bg-paper-well",
          current && "bg-paper-well",
          step.undone && "text-graphite"
        )}
        aria-current={current ? "true" : undefined}
        data-step={step.summary}
        onClick={onClick}
      >
        <Icon
          className="mt-1 size-3 shrink-0"
          aria-label={step.author === "agent" ? "Agent" : "You"}
        />
        <span className="min-w-0">
          <span className="block truncate">{step.summary}</span>
          <span className="block text-xs text-graphite">
            {step.undone ? "Undone · " : ""}
            {ago(step.at)}
          </span>
        </span>
      </button>
    </li>
  )
}

/** The bar over a past state: what it is, Back to now, and Restore. */
export function PastBar({
  viewing,
  refused,
  onBack,
  onRestore,
}: {
  readonly viewing: Viewing
  readonly refused: boolean
  readonly onBack: () => void
  readonly onRestore: () => void
}) {
  return (
    <div
      role="status"
      aria-label="Viewing a past state"
      className="flex items-center gap-2 border-b border-rule bg-paper-well px-3 py-1 text-xs text-ink"
    >
      <span className="min-w-0 truncate">
        {refused ? (
          "Not restored: this step is no longer in the History."
        ) : (
          <>
            As it was after{" "}
            <span className="font-medium">{viewing.step.summary}</span> ·{" "}
            {ago(viewing.step.at)}
          </>
        )}
      </span>
      <button type="button" className={`${BUTTON} ml-auto`} onClick={onBack}>
        Back to now
      </button>
      <button
        type="button"
        className={PRIMARY}
        disabled={refused}
        onClick={onRestore}
      >
        Restore
      </button>
    </div>
  )
}
