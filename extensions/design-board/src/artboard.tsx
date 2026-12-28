/*
 * One Artboard on the board: its label row (name, size, page errors, open
 * Design Comments, and Present, Download and Remove) over its page at its
 * real viewport, which the board scales. A page takes the pointer only
 * when that is what the tool means: the selected Artboard in Select, every
 * Artboard in Comment and Edit text, none in Hand or while the board moves.
 */

import { NodeResizer, useStore, type Node, type NodeProps } from "@xyflow/react"
import {
  Download,
  MessageCircle,
  Play,
  Trash2,
  TriangleAlert,
} from "lucide-react"
import { createContext, useContext, useState } from "react"

import type { FromFrame } from "./bridge.ts"
import type { Artboard, DesignComment, DesignOp, TweakValue } from "./design.ts"
import { Frame } from "./frame.tsx"
import { frameTweaks, numbered } from "./prompts.ts"
import { BUTTON, IconButton, PRIMARY, cn } from "./ui.tsx"

export type Tool = "select" | "hand" | "comment" | "edit"

/** The height of the label row above an Artboard's page, inside its node. */
export const LABEL_HEIGHT = 28

/** What every Artboard on the board reads. */
export type BoardContextValue = {
  /** A past state, from the Design History: nothing on it can change. */
  readonly readOnly: boolean
  readonly tool: Tool
  readonly moving: boolean
  readonly comments: readonly DesignComment[]
  readonly active?: string
  readonly preview?: { id: string; values: Record<string, TweakValue> }
  readonly edit: (ops: DesignOp[]) => void
  readonly hear: (
    artboard: Artboard,
    message: FromFrame,
    frame: HTMLIFrameElement
  ) => void
  readonly present: (id: string) => void
}

export const BoardContext = createContext<BoardContextValue | undefined>(
  undefined
)

export type ArtboardNodeData = { artboard: Artboard }
export type ArtboardFlowNode = Node<ArtboardNodeData, "artboard">

export const toNode = (
  artboard: Artboard,
  selected = false
): ArtboardFlowNode => ({
  id: artboard.id,
  type: "artboard",
  position: { x: artboard.x, y: artboard.y },
  width: artboard.width,
  height: artboard.height + LABEL_HEIGHT,
  data: { artboard },
  selected,
})

/** The page errors heard since the html last changed. */
function useErrors(html: string) {
  const [errors, setErrors] = useState<{ html: string; list: string[] }>({
    html,
    list: [],
  })
  const list = errors.html === html ? errors.list : []
  const add = (message: string) =>
    setErrors((now) => ({
      html,
      list: now.html === html ? [...now.list, message].slice(-20) : [message],
    }))
  return { list, add }
}

function frameMode(tool: Tool) {
  return tool === "comment" ? "comment" : tool === "edit" ? "edit" : "interact"
}

export function ArtboardNode({ data, selected }: NodeProps<ArtboardFlowNode>) {
  const board = useContext(BoardContext)!
  const { artboard } = data
  const errors = useErrors(artboard.html)
  const mine = numbered(board.comments, artboard.id)
  const pins = mine.map(({ comment, n }) => ({
    id: comment.id,
    n,
    x: comment.x,
    y: comment.y,
    resolved: !!comment.resolved,
    active: board.active === comment.id,
  }))
  const shown =
    board.preview?.id === artboard.id
      ? { ...artboard, values: board.preview.values }
      : artboard
  const reaching = board.tool === "comment" || board.tool === "edit"
  const interactive =
    !board.moving && (reaching || (board.tool === "select" && selected))

  const onMessage = (message: FromFrame, frame: HTMLIFrameElement) => {
    if (message.type === "error") errors.add(message.message)
    else board.hear(artboard, message, frame)
  }

  return (
    <>
      <NodeResizer
        isVisible={selected && board.tool === "select" && !board.readOnly}
        minWidth={120}
        minHeight={120 + LABEL_HEIGHT}
        color="var(--ink)"
        onResizeEnd={(_event, box) =>
          board.edit([
            {
              op: "move",
              id: artboard.id,
              x: Math.round(box.x),
              y: Math.round(box.y),
            },
            {
              op: "resize",
              id: artboard.id,
              width: Math.round(box.width),
              height: Math.round(box.height - LABEL_HEIGHT),
            },
          ])
        }
      />
      <div
        className="group flex h-full w-full flex-col"
        data-artboard={artboard.name}
        data-artboard-id={artboard.id}
        data-selected={selected ? "true" : "false"}
      >
        <Label
          artboard={artboard}
          selected={selected}
          errors={errors.list}
          open={mine.filter((c) => !c.comment.resolved).length}
        />
        <div
          className={cn(
            "relative min-h-0 flex-1 overflow-hidden border bg-paper",
            selected ? "border-ink" : "border-rule"
          )}
        >
          <Frame
            artboard={shown}
            tweaks={frameTweaks(shown)}
            mode={frameMode(board.tool)}
            pins={pins}
            interactive={interactive}
            onMessage={onMessage}
            className="block h-full w-full border-0"
          />
        </div>
      </div>
    </>
  )
}

function Label({
  artboard,
  selected,
  errors,
  open,
}: {
  readonly artboard: Artboard
  readonly selected: boolean
  readonly errors: readonly string[]
  readonly open: number
}) {
  const board = useContext(BoardContext)!
  const [confirming, setConfirming] = useState(false)
  // Drawn at its own size below 100%, so it reads at any zoom: scaled up
  // by 1/zoom from the bottom-left, across the Artboard's width.
  const zoom = useStore((state) => state.transform[2])
  const up = 1 / Math.min(zoom, 1)
  return (
    <div className="relative z-10 h-7 shrink-0">
      <div
        className="absolute bottom-0 left-0 flex h-7 w-max origin-bottom-left items-center gap-2 text-xs whitespace-nowrap text-graphite"
        // At least the Artboard's width, wider for a narrow one's name.
        style={{ minWidth: `${100 / up}%`, transform: `scale(${up})` }}
        data-artboard-label
      >
        <span className="font-medium text-ink">{artboard.name}</span>
        <span className="font-mono">
          {artboard.width}×{artboard.height}
        </span>
        {errors.length > 0 && (
          <span
            className="flex items-center gap-1 text-vermilion"
            title={errors.join("\n")}
            data-errors={errors.length}
          >
            <TriangleAlert className="size-3" aria-hidden />
            {errors.length}
          </span>
        )}
        {open > 0 && (
          <span
            className="flex items-center gap-1"
            title={`${open} open Design Comment${open === 1 ? "" : "s"}`}
            data-open-comments={open}
          >
            <MessageCircle className="size-3" aria-hidden />
            {open}
          </span>
        )}
        <span
          className={cn(
            "nodrag ml-auto flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100",
            (selected || confirming) && "opacity-100"
          )}
        >
          <IconButton
            label={`Present ${artboard.name}`}
            title="Present"
            onClick={() => board.present(artboard.id)}
          >
            <Play />
          </IconButton>
          <IconButton
            label={`Download ${artboard.name}`}
            title="Download HTML"
            onClick={() => download(artboard)}
          >
            <Download />
          </IconButton>
          {!board.readOnly && (
            <IconButton
              label={`Remove ${artboard.name}`}
              title="Remove"
              onClick={() => setConfirming(true)}
            >
              <Trash2 />
            </IconButton>
          )}
        </span>
        {confirming && (
          <ConfirmRemove
            artboard={artboard}
            onDone={() => setConfirming(false)}
          />
        )}
      </div>
    </div>
  )
}

function ConfirmRemove({
  artboard,
  onDone,
}: {
  readonly artboard: Artboard
  readonly onDone: () => void
}) {
  const board = useContext(BoardContext)!
  return (
    <div
      role="alertdialog"
      aria-label={`Remove ${artboard.name}`}
      className="nodrag absolute top-7 right-0 z-10 flex w-72 flex-col gap-2 border border-rule bg-paper p-3 text-small text-ink"
      onKeyDown={(event) => event.key === "Escape" && onDone()}
    >
      <p>Remove “{artboard.name}” and its Design Comments?</p>
      <div className="flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onDone} autoFocus>
          Cancel
        </button>
        <button
          type="button"
          className={PRIMARY}
          onClick={() => {
            onDone()
            board.edit([{ op: "remove", id: artboard.id }])
          }}
        >
          Remove
        </button>
      </div>
    </div>
  )
}

/** The Artboard's html as a file, without the bridge: what the Agent wrote. */
function download(artboard: Artboard) {
  const url = URL.createObjectURL(
    new Blob([artboard.html], { type: "text/html" })
  )
  const name =
    artboard.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || artboard.id
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: `${name}.html`,
  })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
