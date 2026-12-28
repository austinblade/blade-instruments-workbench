import type { Attachment } from "@workbench/host-api"
import { GitForkIcon, PencilIcon, RotateCcwIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"

import { KeptAttachments } from "./attachment-chip"
import { CopyButton } from "./copy"

/** A mention of a file: @ at the start of a word, then its path. */
const MENTION = /(?<=^|\s)(@[^\s@]+)/

/** `text` as typed, with each mention of a file standing out. */
function Typed({ text }: { text: string }) {
  return text.split(MENTION).map((part, i) =>
    // split keeps what MENTION captured at the odd places.
    i % 2 ? (
      <span key={i} data-mention className="font-mono text-small text-indigo">
        {part}
      </span>
    ) : (
      part
    )
  )
}

/** The Skill a Prompt named at its start, standing out as a mention does. */
const Named = ({ skill }: { skill: string }) => (
  <span data-skill className="font-mono text-small text-indigo">
    /{skill}
  </span>
)

export type PromptActions = {
  working: boolean
  onEdit(): Promise<void>
  onRetry(): Promise<void>
  onFork(): Promise<void>
}

/** What a failed action says, before the Host's reason. */
const FAILED = {
  onEdit: "Couldn't fork to edit",
  onRetry: "Couldn't send again",
  onFork: "Couldn't fork",
} as const

function PromptActionBar({
  text,
  steered,
  actions,
}: {
  text: string
  steered?: boolean
  actions?: PromptActions
}) {
  const [error, setError] = useState<string>()
  const blocked = actions?.working ?? false
  const reason = blocked ? "Wait for the Run to finish" : undefined
  /** Run the action `name`, and say so here if the Host refuses it. */
  const run = (name: keyof typeof FAILED) => () => {
    if (!actions) return
    setError(undefined)
    actions[name]().catch((failed: Error) =>
      setError(`${FAILED[name]}: ${failed.message}`)
    )
  }
  return (
    <>
      <div
        data-actions
        className="-mt-1 flex opacity-0 group-hover/prompt:opacity-100 focus-within:opacity-100"
      >
        <CopyButton text={text} label="prompt" iconOnly />
        {actions && !steered && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Edit and send again"
              title={reason ?? "Edit and send again"}
              disabled={blocked}
              onClick={run("onEdit")}
              className="size-6 text-graphite"
            >
              <PencilIcon className="size-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Send again"
              title={reason ?? "Send again"}
              disabled={blocked}
              onClick={run("onRetry")}
              className="size-6 text-graphite"
            >
              <RotateCcwIcon className="size-3" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Fork from here"
              title={reason ?? "Fork from here"}
              disabled={blocked}
              onClick={run("onFork")}
              className="size-6 text-graphite"
            >
              <GitForkIcon className="size-3" />
            </Button>
          </>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="pb-6 text-small text-destructive wrap-anywhere"
        >
          {error}
        </p>
      )}
    </>
  )
}

/**
 * A Prompt I sent, as I typed it, with what it carried under it. The
 * Skill it asked the Agent to follow stands out at its start. Hover or
 * focus reveals actions to copy, edit and send again, retry, or fork.
 */
export function Prompt({
  sessionId,
  text,
  attachments,
  skill,
  steered,
  actions,
}: {
  sessionId: string
  text: string
  attachments?: Attachment[]
  skill?: string
  steered?: boolean
  actions?: PromptActions
}) {
  const named = skill && text.startsWith(`/${skill}`) ? skill : undefined
  return (
    <div
      data-item="prompt"
      data-steered={steered || undefined}
      className="group/prompt ml-12 flex flex-col items-end gap-1"
    >
      {steered && (
        <span className="font-pixel text-pixel-label text-muted-foreground uppercase">
          Steered
        </span>
      )}
      <div className="flex max-w-full min-w-0 flex-col gap-3 border bg-paper-well px-4 py-3">
        {text && (
          <span data-prompt-text className="whitespace-pre-wrap wrap-anywhere">
            {named && <Named skill={named} />}
            <Typed text={named ? text.slice(named.length + 1) : text} />
          </span>
        )}
        {attachments && (
          <KeptAttachments sessionId={sessionId} attachments={attachments} />
        )}
      </div>
      <PromptActionBar text={text} steered={steered} actions={actions} />
    </div>
  )
}
