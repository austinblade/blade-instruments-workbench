import type { Attachment } from "@workbench/host-api"
import { GitForkIcon, PencilIcon, RotateCcwIcon } from "lucide-react"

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
  onEdit(): void
  onRetry(): void
  onFork(): void
}

function PromptActionBar({
  text,
  steered,
  actions,
}: {
  text: string
  steered?: boolean
  actions?: PromptActions
}) {
  const blocked = actions?.working ?? false
  const reason = blocked ? "Wait for the Run to finish" : undefined
  return (
    <div
      data-actions
      className="flex opacity-0 group-hover/prompt:opacity-100 focus-within:opacity-100"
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
            onClick={actions.onEdit}
            className="text-graphite"
          >
            <PencilIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Send again"
            title={reason ?? "Send again"}
            disabled={blocked}
            onClick={actions.onRetry}
            className="text-graphite"
          >
            <RotateCcwIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Fork from here"
            title={reason ?? "Fork from here"}
            disabled={blocked}
            onClick={actions.onFork}
            className="text-graphite"
          >
            <GitForkIcon />
          </Button>
        </>
      )}
    </div>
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
      <div className="flex flex-col gap-3 border bg-paper-well px-4 py-3">
        {text && (
          <span data-prompt-text className="whitespace-pre-wrap">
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
