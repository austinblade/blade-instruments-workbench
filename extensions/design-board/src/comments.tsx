/*
 * The two cards a pin opens, drawn over the board at the pin rather than
 * in the page, so they stay readable at any zoom: a new Design Comment's
 * composer, and a Design Comment's thread.
 *
 * "Send to agent" is on by default: a Design Comment is usually a request.
 * Off, it is a note on the page and nothing more.
 */

import { Bot, Check, RotateCcw, Trash2, User, X } from "lucide-react"
import { useState, type ReactNode } from "react"

import type { DesignComment, ElementRef } from "./design.ts"
import { ago } from "./prompts.ts"
import { CARD, FIELD, IconButton, PRIMARY } from "./ui.tsx"

/** Where a card sits over the board, in the board's pixels, and the board's size. */
export type Spot = { left: number; top: number }
export type Bounds = { width: number; height: number }

const CARD_WIDTH = 288

function Card({
  spot,
  bounds,
  label,
  actions,
  onClose,
  children,
}: {
  readonly spot: Spot
  readonly bounds: Bounds
  readonly label: string
  readonly actions?: ReactNode
  readonly onClose: () => void
  readonly children: ReactNode
}) {
  // Kept inside the board: left of the pin near the right edge, never above the top.
  const left = Math.max(
    8,
    Math.min(spot.left + 12, bounds.width - CARD_WIDTH - 8)
  )
  const top = Math.max(8, Math.min(spot.top + 8, bounds.height - 240))
  return (
    <div
      role="dialog"
      aria-label={label}
      className={`${CARD} absolute z-20 flex w-72 flex-col`}
      style={{ left, top }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <header className="flex items-center gap-1 border-b border-rule py-1 pr-1 pl-3">
        <h2 className="min-w-0 flex-1 truncate text-xs text-graphite">
          {label}
        </h2>
        {actions}
        <IconButton label="Close" onClick={onClose}>
          <X />
        </IconButton>
      </header>
      <div className="flex flex-col gap-2 p-3">{children}</div>
    </div>
  )
}

const short = (text: string) =>
  text.length > 24 ? `${text.slice(0, 23)}…` : text

/** An element as a card's title names it: `h1 "Simple pricing…"`. */
export const elementName = (element: ElementRef | undefined) =>
  element
    ? `${element.tag}${element.text ? ` "${short(element.text)}"` : ""}`
    : "the Artboard"

const submitOnCmdEnter =
  (submit: () => void) => (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit()
  }

export function DraftCard({
  spot,
  bounds,
  element,
  onPost,
  onClose,
}: {
  readonly spot: Spot
  readonly bounds: Bounds
  readonly element?: ElementRef
  readonly onPost: (text: string, send: boolean) => void
  readonly onClose: () => void
}) {
  const [text, setText] = useState("")
  const [send, setSend] = useState(true)
  const post = () => {
    if (text.trim()) onPost(text.trim(), send)
  }
  return (
    <Card
      spot={spot}
      bounds={bounds}
      label={`Comment on ${elementName(element)}`}
      onClose={onClose}
    >
      <textarea
        aria-label="Design Comment"
        autoFocus
        placeholder="Ask for a change, or leave a note"
        className={`${FIELD} min-h-20 resize-none`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={submitOnCmdEnter(post)}
      />
      <footer className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-2 text-xs text-ink">
          <input
            type="checkbox"
            checked={send}
            onChange={(e) => setSend(e.target.checked)}
            className="size-4 accent-ink"
          />
          Send to agent
        </label>
        <button
          type="button"
          className={PRIMARY}
          disabled={!text.trim()}
          onClick={post}
        >
          Comment
        </button>
      </footer>
    </Card>
  )
}

export function ThreadCard({
  spot,
  bounds,
  comment,
  n,
  onReply,
  onResolve,
  onDelete,
  onClose,
}: {
  readonly spot: Spot
  readonly bounds: Bounds
  readonly comment: DesignComment
  readonly n: number
  readonly onReply: (text: string) => void
  readonly onResolve: (resolved: boolean) => void
  readonly onDelete: () => void
  readonly onClose: () => void
}) {
  const [text, setText] = useState("")
  const reply = () => {
    if (!text.trim()) return
    onReply(text.trim())
    setText("")
  }
  return (
    <Card
      spot={spot}
      bounds={bounds}
      label={`Design Comment ${n} · ${elementName(comment.element)}`}
      onClose={onClose}
      actions={
        <>
          <IconButton
            label={comment.resolved ? "Reopen" : "Resolve"}
            onClick={() => onResolve(!comment.resolved)}
          >
            {comment.resolved ? <RotateCcw /> : <Check />}
          </IconButton>
          <IconButton label="Delete Design Comment" onClick={onDelete}>
            <Trash2 />
          </IconButton>
        </>
      }
    >
      <ol
        className="flex max-h-60 flex-col gap-3 overflow-auto text-small"
        data-thread={comment.id}
        data-resolved={comment.resolved ? "true" : "false"}
      >
        <Entry
          author="user"
          at={comment.at}
          text={comment.text}
          note={comment.sent ? "sent to agent" : undefined}
        />
        {comment.replies.map((r, i) => (
          <Entry key={i} author={r.author} at={r.at} text={r.text} />
        ))}
      </ol>
      <textarea
        aria-label="Reply"
        placeholder={comment.sent ? "Reply — goes to the agent" : "Reply"}
        className={`${FIELD} min-h-12 resize-none`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={submitOnCmdEnter(reply)}
      />
      <footer className="flex justify-end">
        <button
          type="button"
          className={PRIMARY}
          disabled={!text.trim()}
          onClick={reply}
        >
          Reply
        </button>
      </footer>
    </Card>
  )
}

function Entry({
  author,
  at,
  text,
  note,
}: {
  readonly author: "user" | "agent"
  readonly at: number
  readonly text: string
  readonly note?: string
}) {
  const Icon = author === "agent" ? Bot : User
  return (
    <li className="flex flex-col gap-1">
      <span className="flex items-center gap-1 text-xs text-graphite">
        <Icon className="size-3" aria-hidden />
        <span className="font-medium text-ink">
          {author === "agent" ? "Agent" : "You"}
        </span>
        · {ago(at)}
        {note ? ` · ${note}` : ""}
      </span>
      <p className="whitespace-pre-wrap">{text}</p>
    </li>
  )
}
