import type { Attachment } from "@workbench/host-api"

import { KeptAttachments } from "./attachment-chip"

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

/** A Prompt I sent, as I typed it, with what it carried under it. */
export function Prompt({
  sessionId,
  text,
  attachments,
  steered,
}: {
  sessionId: string
  text: string
  attachments?: Attachment[]
  steered?: boolean
}) {
  return (
    <div
      data-item="prompt"
      data-steered={steered || undefined}
      className="ml-12 flex flex-col items-end gap-1"
    >
      {steered && (
        <span className="font-pixel text-pixel-label text-muted-foreground uppercase">
          Steered
        </span>
      )}
      <div className="flex flex-col gap-3 border bg-paper-well px-4 py-3">
        {text && (
          <span data-prompt-text className="whitespace-pre-wrap">
            <Typed text={text} />
          </span>
        )}
        {attachments && (
          <KeptAttachments sessionId={sessionId} attachments={attachments} />
        )}
      </div>
    </div>
  )
}
