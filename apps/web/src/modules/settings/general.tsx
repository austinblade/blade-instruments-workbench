import type { UpdateState, Updates } from "@workbench/desktop-bridge"
import type { SessionSummary } from "@workbench/host-api"
import { RotateCwIcon } from "lucide-react"
import type { CSSProperties, ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { desktop } from "@/lib/desktop"
import { WORKBENCH_VERSION } from "@/lib/version"

import { useHoldingSession, useUpdates } from "./updates"

/*
 * General, in Settings: this copy of the Workbench, and how it stays
 * current. In Desktop, its Update: checked and fetched in the background,
 * installed only when I restart. In a browser, just the version.
 */

export function GeneralSection() {
  const updates = useUpdates()
  return (
    <div data-general className="flex flex-col gap-6">
      {updates ? (
        <>
          <VersionRow updates={updates} />
          <AutomaticRow automatic={updates.automatic} />
        </>
      ) : (
        <Row
          title={`Workbench ${WORKBENCH_VERSION}`}
          says="Updates come with the Desktop app."
        />
      )}
    </div>
  )
}

function VersionRow({ updates }: { updates: Updates }) {
  const holding = useHoldingSession()
  const { state, running } = updates
  if (state.kind === "ready")
    return (
      <Row
        mark
        title={`Workbench ${state.version} is ready`}
        says={holding ? heldBy(holding) : RESTART}
        meta={
          <>
            Running {running} ·{" "}
            <a
              href={state.notes}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4 hover:text-foreground"
            >
              What’s new
            </a>
          </>
        }
        action={
          <Button
            size="sm"
            disabled={holding !== undefined}
            onClick={() => void desktop()?.updates.restart()}
          >
            <RotateCwIcon />
            Restart to update
          </Button>
        }
      />
    )
  if (state.kind === "downloading")
    return (
      <Row
        title={`Workbench ${running}`}
        says={`Downloading ${state.version} in the background.`}
        meta={`${Math.round(state.percent)}%`}
      >
        <Progress percent={state.percent} />
      </Row>
    )
  return (
    <Row
      title={`Workbench ${running}`}
      says={SAYS[state.kind]}
      meta={checked(state)}
      action={
        <Button
          variant="outline"
          size="sm"
          disabled={state.kind === "checking"}
          onClick={() => void desktop()?.updates.check()}
        >
          Check for updates
        </Button>
      }
    />
  )
}

const RESTART =
  "Restart to finish. Sessions reopen where you left them; open Terminals close."

const SAYS = {
  current: "Up to date.",
  checking: "Checking…",
  failed: "Couldn’t check for updates.",
} as const

/** Why I can't restart yet: a Session the restart would cut off. */
const heldBy = (session: SessionSummary) => {
  const name = `“${session.name ?? "a Session"}”`
  return session.status === "blocked"
    ? `You can restart once you answer the Agent in ${name}.`
    : `You can restart once the Agent finishes in ${name}.`
}

const checked = (state: UpdateState) =>
  state.kind === "current" && state.checkedAt
    ? `Checked at ${new Date(state.checkedAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })}`
    : undefined

function AutomaticRow({ automatic }: { automatic: boolean }) {
  return (
    <Row
      title="Download updates automatically"
      titleId="settings-automatic-updates"
      says="New versions download in the background. Workbench never restarts on its own."
      action={
        <Switch
          aria-labelledby="settings-automatic-updates"
          checked={automatic}
          onCheckedChange={(on) => void desktop()?.updates.setAutomatic(on)}
        />
      }
    />
  )
}

/** A hairline that fills as an Update downloads. */
function Progress({ percent }: { percent: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Downloading"
      aria-valuenow={Math.round(percent)}
      className="my-1 h-px w-56 max-w-full bg-rule"
    >
      <div
        className="h-px w-(--progress) bg-foreground"
        style={
          {
            "--progress": `${Math.min(100, Math.max(0, percent))}%`,
          } as CSSProperties
        }
      />
    </div>
  )
}

/** One setting: what it is and says on the left, its control on the right. */
function Row({
  title,
  titleId,
  says,
  meta,
  mark = false,
  action,
  children,
}: {
  title: string
  titleId?: string
  says: string
  meta?: ReactNode
  mark?: boolean
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
      <div className="flex min-w-0 max-w-dialog flex-col gap-1">
        <p
          id={titleId}
          data-update-title
          className="flex items-center gap-2 text-body font-medium text-foreground"
        >
          {mark && <span aria-hidden className="size-2 shrink-0 bg-celadon" />}
          {title}
        </p>
        <p data-update-says className="text-small text-muted-foreground">
          {says}
        </p>
        {children}
        {meta && (
          <p className="font-mono text-xs text-muted-foreground">{meta}</p>
        )}
      </div>
      {action}
    </div>
  )
}
