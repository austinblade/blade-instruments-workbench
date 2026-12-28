/*
 * The board: the Current Design's Artboards on a pannable, zoomable
 * canvas, with the tools (Select, Hand, Comment, Edit text), Undo, Redo
 * and History, the selected Artboard's viewport and Tweaks, and Present.
 * Everything the person does ends as ops on the Design (live.ts) or, for
 * what only the Agent can do, a Prompt queued as theirs.
 */

import { ReactFlowProvider } from "@xyflow/react"
import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import type { ExtensionWebViewProps } from "@workbench/extension-api"

import { BoardContext, type BoardContextValue, type Tool } from "./artboard.tsx"
import { Canvas, useNodes } from "./canvas.tsx"
import { Cards, useCards } from "./cards.tsx"
import type { Artboard, DesignOp, DesignRecord } from "./design.ts"
import { HistoryPanel, PastBar, type Viewing } from "./history-panel.tsx"
import { ask, type LiveDesign } from "./live.ts"
import type { HistoryEntry } from "./protocol.ts"
import { Presenter } from "./present.tsx"
import { TOOLS, Toolbar } from "./toolbar.tsx"
import { TweaksPanel } from "./tweaks.tsx"

export type HeaderSlot = (board: {
  present: () => void
  disabled: boolean
  /** A past state's name, as it was; its menu would act on now. */
  pastName?: string
}) => ReactNode

type Props = {
  readonly live: LiveDesign & { current: string }
  readonly props: ExtensionWebViewProps
  readonly header: HeaderSlot
}

/** A past state from the History, drawn instead of now until restored or left. */
function useViewing(
  live: Props["live"],
  client: ExtensionWebViewProps["client"]
) {
  const [viewing, setViewing] = useState<Viewing>()
  const [refused, setRefused] = useState(false)
  const asked = useRef(0)
  const view = async (step: HistoryEntry | undefined) => {
    const mine = ++asked.current
    setRefused(false)
    const past = step
      ? await ask(client, "at", { design: live.current, step: step.id }).then(
          ({ record }) => ({ step, record }),
          () => undefined
        )
      : undefined
    if (mine === asked.current) setViewing(past)
  }
  const restore = async () => {
    if (!viewing) return
    const done = await live.restore(viewing.step.id).catch(() => "gone")
    if (done === "restored") void view(undefined)
    else setRefused(true)
  }
  return { viewing, refused, view, restore }
}

/** ⌘Z and ⌘⇧Z, and the tools' letters, unless a field has the key. */
function keys(
  readOnly: boolean,
  step: (direction: "undo" | "redo") => void,
  choose: (tool: Tool) => void,
  escape: () => void
) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (target.closest("input, textarea, [contenteditable]")) return
    if (e.key === "Escape") return escape()
    if (readOnly) return
    const key = e.key.toLowerCase()
    const mod = e.metaKey || e.ctrlKey
    if (mod && !e.altKey && (key === "z" || key === "y")) {
      e.preventDefault()
      return step(key === "y" || e.shiftKey ? "redo" : "undo")
    }
    if (mod || e.altKey) return
    const picked = TOOLS.find((t) => t.key === key)
    if (picked) choose(picked.id)
  }
}

/** What the board draws from: the record now or as it was, and the person's choices. */
function useBoard({ live, props }: Props) {
  const { viewing, refused, view, restore } = useViewing(live, props.client)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [chosen, setChosen] = useState<Tool>("select")
  const [moving, setMoving] = useState(false)
  const [preview, setPreview] = useState<BoardContextValue["preview"]>()
  const [presenting, setPresenting] = useState<string>()
  // How many Artboards there were when the person last panned or zoomed.
  const [held, setHeld] = useState<number>()
  const boardRef = useRef<HTMLDivElement>(null)
  const readOnly = viewing !== undefined
  const record = viewing ? viewing.record : live.snapshot?.record
  const [nodes, setNodes] = useNodes(record?.artboards)
  const edit = useMemo(
    () => (readOnly ? () => {} : live.edit),
    [readOnly, live.edit]
  )
  const cards = useCards(boardRef, {
    record,
    edit,
    sendPrompt: props.sendPrompt,
  })
  const selectedId = nodes.find((n) => n.selected)?.id
  const selected = record?.artboards.find((a) => a.id === selectedId)
  const choose = (next: Tool) => {
    setChosen(next)
    if (next !== "comment") cards.setCard(undefined)
  }
  return {
    ...{ viewing, refused, view, restore, readOnly, record, edit, cards },
    ...{ historyOpen, setHistoryOpen, moving, setMoving, preview, setPreview },
    ...{ presenting, setPresenting, held, setHeld, boardRef, nodes, setNodes },
    tool: readOnly ? ("hand" as const) : chosen,
    choose,
    selected,
  }
}

type BoardState = ReturnType<typeof useBoard>

function contextOf(s: BoardState): BoardContextValue {
  const { card, hear } = s.cards
  return {
    readOnly: s.readOnly,
    tool: s.tool,
    moving: s.moving,
    comments: s.record?.comments ?? [],
    active: card?.kind === "thread" ? card.id : undefined,
    preview: s.preview,
    edit: s.edit,
    hear: s.readOnly ? () => {} : hear,
    present: s.setPresenting,
  }
}

function Board(props: Props) {
  const { live, header } = props
  const s = useBoard(props)
  const artboards = s.record?.artboards ?? []
  const count = artboards.length
  const escape = () =>
    s.readOnly ? void s.view(undefined) : s.cards.setCard(undefined)
  return (
    <div
      className="flex h-full min-h-0 flex-col bg-paper outline-none"
      data-design-board={live.current}
      data-tool={s.tool}
      data-viewing={s.viewing?.step.summary ?? ""}
      tabIndex={-1}
      onKeyDown={keys(s.readOnly, live.step, s.choose, escape)}
    >
      {header({
        present: () => s.setPresenting(s.selected?.id ?? artboards[0]?.id),
        disabled: count === 0,
        pastName: s.viewing?.record.name,
      })}
      <Toolbar
        tool={s.tool}
        onTool={s.choose}
        snapshot={live.snapshot}
        readOnly={s.readOnly}
        openComments={s.record?.comments.filter((c) => !c.resolved).length ?? 0}
        step={live.step}
        historyOpen={s.historyOpen}
        onHistory={() => {
          s.setHistoryOpen(!s.historyOpen)
          void s.view(undefined)
        }}
        selected={s.selected}
        onViewport={(width, height) =>
          s.selected &&
          s.edit([{ op: "resize", id: s.selected.id, width, height }])
        }
        onHold={() => s.setHeld(count)}
        onFit={() => s.setHeld(undefined)}
      />
      {s.viewing && (
        <PastBar
          viewing={s.viewing}
          refused={s.refused}
          onBack={() => void s.view(undefined)}
          onRestore={() => void s.restore()}
        />
      )}
      <div ref={s.boardRef} className="relative min-h-0 flex-1">
        <BoardContext.Provider value={contextOf(s)}>
          <Canvas
            nodes={s.nodes}
            setNodes={s.setNodes}
            tool={s.tool}
            readOnly={s.readOnly}
            edit={s.edit}
            setMoving={s.setMoving}
            onUserMove={() => {
              s.cards.setCard(undefined)
              s.setHeld(count)
            }}
            held={s.held === count}
          />
        </BoardContext.Provider>
        {s.record && <Overlays s={s} record={s.record} props={props} />}
      </div>
      {s.presenting && count > 0 && (
        <Presenter
          artboards={artboards}
          start={s.presenting}
          onClose={() => s.setPresenting(undefined)}
        />
      )}
    </div>
  )
}

/** What sits over the canvas: the empty note, the Tweaks, the cards and the History. */
function Overlays({
  s,
  record,
  props: { live, props },
}: {
  readonly s: BoardState
  readonly record: DesignRecord
  readonly props: Props
}) {
  const tweaking = s.tool !== "hand" && !s.historyOpen
  return (
    <>
      {record.artboards.length === 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/3 p-6 text-center text-small text-graphite">
          Nothing designed yet. Ask the Agent for a screen.
        </p>
      )}
      {tweaking && s.selected?.tweaks?.length ? (
        <Tweaks artboard={s.selected} s={s} />
      ) : null}
      <Cards
        card={s.cards.card}
        setCard={s.cards.setCard}
        record={record}
        edit={s.edit}
        toAgent={s.cards.toAgent}
      />
      {s.historyOpen && live.snapshot && (
        <HistoryPanel
          client={props.client}
          design={live.current}
          revision={live.snapshot.revision}
          viewing={s.viewing?.step.id}
          onView={(step) => void s.view(step)}
          onClose={() => {
            s.setHistoryOpen(false)
            void s.view(undefined)
          }}
        />
      )}
    </>
  )
}

function Tweaks({
  artboard,
  s,
}: {
  readonly artboard: Artboard
  readonly s: BoardState
}) {
  return (
    <TweaksPanel
      artboard={artboard}
      onPreview={(values) =>
        s.setPreview(values ? { id: artboard.id, values } : undefined)
      }
      onCommit={(values) =>
        s.edit([{ op: "tweak", id: artboard.id, values }] satisfies DesignOp[])
      }
    />
  )
}

export function DesignBoard(props: Props) {
  return (
    <ReactFlowProvider>
      <Board {...props} />
    </ReactFlowProvider>
  )
}
