/*
 * The Artboards on React Flow: pan, zoom, fit, drag and resize. The board
 * fits the Artboards when they first arrive and whenever one is added, and
 * when it changes size, until the person pans or zooms: from then the view
 * is theirs until the next Artboard arrives.
 */

import {
  Background,
  BackgroundVariant,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  useStore,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import { ZoomIn, ZoomOut } from "lucide-react"
import { useEffect, useState } from "react"

import {
  ArtboardNode,
  toNode,
  type ArtboardFlowNode,
  type Tool,
} from "./artboard.tsx"
import type { Artboard, DesignOp } from "./design.ts"
import { IconButton } from "./ui.tsx"

const NODE_TYPES = { artboard: ArtboardNode }
const FIT = { padding: 0.1, maxZoom: 1 }

/** Keeps an Artboard selected across the record changing under it. */
export function useNodes(artboards: readonly Artboard[] | undefined) {
  const [nodes, setNodes] = useState<ArtboardFlowNode[]>([])
  useEffect(() => {
    setNodes((before) =>
      (artboards ?? []).map((a) =>
        toNode(a, before.find((n) => n.id === a.id)?.selected)
      )
    )
  }, [artboards])
  return [nodes, setNodes] as const
}

export function Canvas({
  nodes,
  setNodes,
  tool,
  readOnly,
  edit,
  setMoving,
  onUserMove,
  held,
}: {
  readonly nodes: ArtboardFlowNode[]
  readonly setNodes: (
    update: (now: ArtboardFlowNode[]) => ArtboardFlowNode[]
  ) => void
  readonly tool: Tool
  readonly readOnly: boolean
  readonly edit: (ops: DesignOp[]) => void
  readonly setMoving: (moving: boolean) => void
  /** The person panned or zoomed: hold the view. */
  readonly onUserMove: () => void
  readonly held: boolean
}) {
  const selecting = tool === "select" && !readOnly
  return (
    <ReactFlow
      nodes={nodes}
      nodeTypes={NODE_TYPES}
      onNodesChange={(changes) =>
        setNodes((now) => applyNodeChanges(changes, now))
      }
      onNodeDragStart={() => setMoving(true)}
      onNodeDragStop={(_event, _node, dragged) => {
        setMoving(false)
        edit(
          dragged.map((n) => ({
            op: "move",
            id: n.id,
            x: Math.round(n.position.x),
            y: Math.round(n.position.y),
          }))
        )
      }}
      onMoveStart={(event) => {
        // A null event is a move made in code, a refit, not the person's.
        if (!event) return
        setMoving(true)
        onUserMove()
      }}
      onMoveEnd={() => setMoving(false)}
      panOnDrag={tool === "hand" || readOnly}
      panOnScroll
      selectionOnDrag={selecting}
      nodesDraggable={selecting}
      nodesConnectable={false}
      elementsSelectable={tool !== "hand" && !readOnly}
      // No delete key: an Artboard is the Agent's work; its Remove asks first.
      deleteKeyCode={null}
      minZoom={0.05}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
      className={
        tool === "hand" || readOnly
          ? "cursor-grab bg-paper-well"
          : "bg-paper-well"
      }
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={20}
        size={1}
        color="var(--rule)"
      />
      <Refit count={nodes.length} held={held} />
    </ReactFlow>
  )
}

function Refit({ count, held }: { count: number; held: boolean }) {
  const { fitView } = useReactFlow()
  const width = useStore((state) => state.width)
  const height = useStore((state) => state.height)
  useEffect(() => {
    if (count > 0 && !held) void fitView(FIT)
  }, [count, held, width, height, fitView])
  return null
}

/** Zoom out, the percentage (zoom to fit), zoom in. */
export function Zoom({
  onHold,
  onFit,
}: {
  readonly onHold: () => void
  readonly onFit: () => void
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const zoom = Math.round(useStore((state) => state.transform[2]) * 100)
  return (
    <span className="flex items-center">
      <IconButton
        label="Zoom out"
        onClick={() => {
          onHold()
          void zoomOut()
        }}
      >
        <ZoomOut />
      </IconButton>
      <button
        type="button"
        title="Zoom to fit"
        aria-label={`Zoom to fit, ${zoom}%`}
        className="h-6 w-12 font-mono text-xs text-graphite tabular-nums hover:bg-paper-well hover:text-ink"
        data-zoom={zoom}
        onClick={() => {
          onFit()
          void fitView(FIT)
        }}
      >
        {zoom}%
      </button>
      <IconButton
        label="Zoom in"
        onClick={() => {
          onHold()
          void zoomIn()
        }}
      >
        <ZoomIn />
      </IconButton>
    </span>
  )
}
