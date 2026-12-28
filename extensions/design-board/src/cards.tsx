/*
 * What the person does in a page, and what it becomes: a pick opens a
 * Design Comment's draft, a pin its thread, and a text edit is an `edit`
 * op when the text is in the html once, else a Prompt to the Agent.
 */

import { useCallback, useState, type RefObject } from "react"

import type { FromFrame } from "./bridge.ts"
import { DraftCard, ThreadCard, type Bounds, type Spot } from "./comments.tsx"
import type { Artboard, DesignOp, DesignRecord, ElementRef } from "./design.ts"
import {
  commentId,
  commentPrompt,
  directEdit,
  numbered,
  replyPrompt,
  textEditPrompt,
} from "./prompts.ts"

export type CardState =
  | {
      kind: "draft"
      artboard: string
      x: number
      y: number
      element: ElementRef
      spot: Spot
      bounds: Bounds
    }
  | { kind: "thread"; id: string; spot: Spot; bounds: Bounds }

type Sinks = {
  readonly record: DesignRecord | undefined
  readonly edit: (ops: DesignOp[]) => void
  readonly sendPrompt: (text: string) => Promise<void>
}

/** A point in a frame's viewport, as a spot on the board: the frame is scaled by the zoom. */
function spotOf(
  board: HTMLElement | null,
  frame: HTMLIFrameElement,
  clientX: number,
  clientY: number
) {
  const box = frame.getBoundingClientRect()
  const scale = frame.offsetWidth ? box.width / frame.offsetWidth : 1
  const on = board?.getBoundingClientRect() ?? new DOMRect()
  return {
    spot: {
      left: box.left + clientX * scale - on.left,
      top: box.top + clientY * scale - on.top,
    },
    bounds: { width: on.width, height: on.height },
  }
}

export function useCards(
  boardRef: RefObject<HTMLElement | null>,
  sinks: Sinks
) {
  const [card, setCard] = useState<CardState>()
  const { record, edit, sendPrompt } = sinks
  const name = record?.name ?? ""
  const toAgent = useCallback(
    (text: string) => void sendPrompt(text).catch(() => {}),
    [sendPrompt]
  )
  const hear = useCallback(
    (artboard: Artboard, message: FromFrame, frame: HTMLIFrameElement) => {
      if (message.type === "pick") {
        const at = spotOf(
          boardRef.current,
          frame,
          message.clientX,
          message.clientY
        )
        setCard({
          kind: "draft",
          artboard: artboard.id,
          x: message.x,
          y: message.y,
          element: message.element,
          ...at,
        })
      } else if (message.type === "pin") {
        const at = spotOf(
          boardRef.current,
          frame,
          message.clientX,
          message.clientY
        )
        setCard({ kind: "thread", id: message.id, ...at })
      } else if (message.type === "text") {
        const direct = directEdit(artboard.html, message.before, message.after)
        if (direct) edit([{ op: "edit", id: artboard.id, edits: [direct] }])
        else toAgent(textEditPrompt(message, artboard, name))
      }
    },
    [boardRef, edit, name, toAgent]
  )
  return { card, setCard, hear, toAgent }
}

export function Cards({
  card,
  setCard,
  record,
  edit,
  toAgent,
}: {
  readonly card: CardState | undefined
  readonly setCard: (card: CardState | undefined) => void
  readonly record: DesignRecord
  readonly edit: (ops: DesignOp[]) => void
  readonly toAgent: (text: string) => void
}) {
  const close = () => setCard(undefined)
  if (card?.kind === "draft") {
    const on = record.artboards.find((a) => a.id === card.artboard)
    if (!on) return null
    const post = (text: string, sent: boolean) => {
      const id = commentId()
      const { x, y, element } = card
      edit([
        {
          op: "comment",
          comment: {
            id,
            artboard: on.id,
            x,
            y,
            element,
            text,
            at: Date.now(),
            sent,
          },
        },
      ])
      if (sent) toAgent(commentPrompt({ id, text, element }, on, record.name))
      setCard({ kind: "thread", id, spot: card.spot, bounds: card.bounds })
    }
    return (
      <DraftCard
        spot={card.spot}
        bounds={card.bounds}
        element={card.element}
        onPost={post}
        onClose={close}
      />
    )
  }
  if (card?.kind !== "thread") return null
  const thread = record.comments.find((c) => c.id === card.id)
  const on = thread && record.artboards.find((a) => a.id === thread.artboard)
  if (!thread || !on) return null
  return (
    <ThreadCard
      spot={card.spot}
      bounds={card.bounds}
      comment={thread}
      n={
        numbered(record.comments, on.id).find((c) => c.comment.id === thread.id)
          ?.n ?? 0
      }
      onReply={(text) => {
        edit([
          {
            op: "reply",
            id: thread.id,
            reply: { author: "user", text, at: Date.now() },
          },
        ])
        if (thread.sent) toAgent(replyPrompt(thread, text, on, record.name))
      }}
      onResolve={(resolved) =>
        edit([{ op: "resolve", id: thread.id, resolved }])
      }
      onDelete={() => {
        edit([{ op: "uncomment", id: thread.id }])
        close()
      }}
      onClose={close}
    />
  )
}
