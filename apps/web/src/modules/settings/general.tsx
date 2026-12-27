import type { UpdateState, Updates } from "@workbench/desktop-bridge"
import type { SessionSummary } from "@workbench/host-api"
import { LoaderCircleIcon, RotateCwIcon } from "lucide-react"
import { useEffect, useState, type CSSProperties, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Switch } from "@/components/ui/switch"
import { desktop } from "@/lib/desktop"
import { useHost } from "@/modules/connection"
import { WORKBENCH_VERSION } from "@/lib/version"

import { setAskBeforeDiscarding, useAskBeforeDiscarding } from "./ask-discard"
import { useHoldingSession, useUpdates } from "./updates"

/*
 * General, in Settings: this copy of the Workbench, and how it stays
 * current. In Desktop, its Update: checked and fetched in the background,
 * installed only when I restart. In a browser, just the version. Whether
 * the Agent suggests my next Prompt, which the Host keeps; and whether
 * Discard in the Changes View asks first.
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
      <SuggestRow />
      <AskDiscardRow />
    </div>
  )
}

function VersionRow({ updates }: { updates: Updates }) {
  const holding = useHoldingSession()
  const { state, running } = updates
  if (state.kind === "ready")
    return (
      <Row
        mark="ready"
        live
        title={`Workbench ${state.version} is ready`}
        says={holding ? heldBy(holding) : RESTART}
        meta={
          <>
            Running {running} ·{" "}
            <a
              href={state.notes}
              target="_blank"
              rel="noreferrer"
              className="text-indigo underline decoration-1 underline-offset-4"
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
  if (state.kind === "installing")
    return (
      <Row
        mark="installing"
        live
        title={`Installing Workbench ${state.version}`}
        says="Workbench quits and opens again on its own when it’s done. This can take a minute."
        meta={`Running ${running}`}
        action={
          <Button size="sm" disabled>
            <LoaderCircleIcon className="animate-spin" />
            Installing…
          </Button>
        }
      >
        <Sweep />
      </Row>
    )
  if (state.kind === "failed" && state.during === "install")
    return (
      <Row
        mark="failed"
        live
        title={`Couldn’t install Workbench ${state.version ?? "the update"}`}
        says={
          holding
            ? heldBy(holding)
            : `Workbench is still on ${running}, and your Sessions are as they were. Try again, or download it from workbench.bladeinstruments.com.`
        }
        meta={`Running ${running}`}
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={holding !== undefined}
            onClick={() => void desktop()?.updates.restart()}
          >
            <RotateCwIcon />
            Try again
          </Button>
        }
      >
        {state.reason && <Details reason={state.reason} />}
      </Row>
    )
  if (state.kind === "downloading")
    return (
      <Row
        live
        title={`Workbench ${running}`}
        says={`Downloading ${state.version} in the background.`}
        meta={`${Math.round(state.percent)}%`}
      >
        <Progress percent={state.percent} />
      </Row>
    )
  return (
    <Row
      live
      title={`Workbench ${running}`}
      says={state.kind === "failed" ? failed(state) : SAYS[state.kind]}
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
} as const

/** What went wrong with the last check or download, and what to do. */
const failed = (state: Extract<UpdateState, { kind: "failed" }>) => {
  const next = "Check your connection, then check for updates again."
  if (state.during === "download")
    return `Couldn’t download ${state.version ?? "the update"}. ${next}`
  if (state.during === "check") return `Couldn’t check for updates. ${next}`
  return `Couldn’t get the update. ${next}`
}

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

/**
 * Suggest a next Prompt: kept by the Host, which asks for each guess, so
 * turning it off spends nothing. Shown once the Host has said.
 */
function SuggestRow() {
  const host = useHost()
  const [on, setOn] = useState<boolean>()
  useEffect(() => {
    let current = true
    host.suggesting().then(
      (kept) => current && setOn(kept),
      () => {}
    )
    return () => void (current = false)
  }, [host])
  const turn = (next: boolean) => {
    setOn(next)
    host.setSuggesting(next).catch(() => setOn(!next))
  }
  return (
    <Row
      title="Suggest a next Prompt"
      titleId="settings-suggest-prompt"
      says={
        on === false
          ? "Off. Runs finish with an empty Composer, and no extra requests are made."
          : "When a Run finishes, the Agent guesses what you’ll ask next and shows it in the empty Composer. Tab takes it. Each guess is a short extra request to the Session’s Model."
      }
      action={
        <Switch
          aria-labelledby="settings-suggest-prompt"
          checked={on ?? false}
          disabled={on === undefined}
          onCheckedChange={turn}
        />
      }
    />
  )
}

function AskDiscardRow() {
  const ask = useAskBeforeDiscarding()
  return (
    <Row
      title="Ask before discarding"
      titleId="settings-ask-discard"
      says="Discard and Discard all ask first. Discarded changes can’t be recovered."
      action={
        <Switch
          aria-labelledby="settings-ask-discard"
          checked={ask}
          onCheckedChange={setAskBeforeDiscarding}
        />
      }
    />
  )
}

/**
 * What stopped an install, as it was said: folded away, since it is for a
 * bug report rather than for me, and names none of the updater's parts.
 */
function Details({ reason }: { reason: string }) {
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="text-xs text-muted-foreground underline decoration-1 underline-offset-4 hover:text-foreground">
        Details
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="mt-2 bg-muted px-2 py-2 font-mono text-xs text-muted-foreground select-text">
          {reason}
        </p>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** A hairline swept while an Update installs: there is no progress to tell. */
function Sweep() {
  return (
    <div
      role="progressbar"
      aria-label="Installing"
      className="my-1 h-px w-56 max-w-full overflow-hidden bg-rule"
    >
      <div className="h-px w-1/3 animate-pulse bg-foreground" />
    </div>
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
  mark,
  live = false,
  action,
  children,
}: {
  title: string
  titleId?: string
  says: string
  meta?: ReactNode
  /** The square before the title: an Update ready, installing or failed. */
  mark?: UpdateMark
  /** Whether what it says changes as an Update goes. */
  live?: boolean
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6 last:border-b-0 last:pb-0">
      <div className="flex min-w-0 max-w-dialog flex-col gap-1">
        <p
          id={titleId}
          data-update-title
          className="flex items-center gap-2 text-body font-medium text-foreground"
        >
          {mark && <Mark mark={mark} />}
          {title}
        </p>
        <p
          data-update-says
          role={live ? "status" : undefined}
          className="text-small text-muted-foreground"
        >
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

export type UpdateMark = "ready" | "installing" | "failed"

/** An Update's square: filled when ready, hollow installing, red failed. */
export function Mark({ mark }: { mark: UpdateMark }) {
  const look = {
    ready: "bg-celadon",
    installing: "border border-celadon",
    failed: "bg-vermilion",
  }[mark]
  return <span aria-hidden className={`size-2 shrink-0 ${look}`} />
}
