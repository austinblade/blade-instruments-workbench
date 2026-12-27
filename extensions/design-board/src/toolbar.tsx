/*
 * The board's toolbar: the tool, Undo, Redo and History on the left; the
 * selected Artboard's viewport and the zoom on the right.
 */

import {
  Hand,
  History,
  Laptop,
  MessageCircle,
  Monitor,
  MousePointer2,
  Redo2,
  Smartphone,
  Tablet,
  Type,
  Undo2,
} from "lucide-react"

import type { Tool } from "./artboard.tsx"
import { Zoom } from "./canvas.tsx"
import type { Artboard } from "./design.ts"
import type { DesignSnapshot } from "./protocol.ts"
import { IconButton, Segmented } from "./ui.tsx"

export const TOOLS: readonly {
  id: Tool
  label: string
  key: string
  icon: typeof Hand
}[] = [
  { id: "select", label: "Select", key: "v", icon: MousePointer2 },
  { id: "hand", label: "Hand", key: "h", icon: Hand },
  { id: "comment", label: "Comment", key: "c", icon: MessageCircle },
  { id: "edit", label: "Edit text", key: "e", icon: Type },
]

/** The viewports an Artboard can be switched to. */
export const VIEWPORTS = [
  { id: "desktop", label: "Desktop", icon: Monitor, width: 1440, height: 900 },
  { id: "laptop", label: "Laptop", icon: Laptop, width: 1280, height: 800 },
  { id: "tablet", label: "Tablet", icon: Tablet, width: 768, height: 1024 },
  { id: "phone", label: "Phone", icon: Smartphone, width: 390, height: 844 },
] as const

export function Toolbar({
  tool,
  onTool,
  snapshot,
  readOnly,
  openComments,
  step,
  historyOpen,
  onHistory,
  selected,
  onViewport,
  onHold,
  onFit,
}: {
  readonly tool: Tool
  readonly onTool: (tool: Tool) => void
  readonly snapshot: DesignSnapshot | undefined
  readonly readOnly: boolean
  readonly openComments: number
  readonly step: (direction: "undo" | "redo") => void
  readonly historyOpen: boolean
  readonly onHistory: () => void
  readonly selected: Artboard | undefined
  readonly onViewport: (width: number, height: number) => void
  readonly onHold: () => void
  readonly onFit: () => void
}) {
  const undo = !readOnly && snapshot?.undo
  const redo = !readOnly && snapshot?.redo
  return (
    <div
      role="toolbar"
      aria-label="Design tools"
      className="flex shrink-0 flex-wrap items-center gap-1 border-b border-rule bg-paper px-2 py-1"
    >
      <Segmented
        label="Tool"
        value={tool}
        disabled={readOnly}
        onChoose={onTool}
        options={TOOLS.map(({ id, label, key, icon: Icon }) => ({
          id,
          label,
          title: `${label} (${key.toUpperCase()})`,
          icon: <Icon aria-hidden />,
          extra:
            id === "comment" && openComments > 0 ? (
              <span className="text-xs tabular-nums">{openComments}</span>
            ) : null,
        }))}
      />
      <IconButton
        label="Undo"
        title={undo ? `Undo ${undo} (⌘Z)` : "Nothing to undo"}
        disabled={!undo}
        onClick={() => step("undo")}
      >
        <Undo2 />
      </IconButton>
      <IconButton
        label="Redo"
        title={redo ? `Redo ${redo} (⌘⇧Z)` : "Nothing to redo"}
        disabled={!redo}
        onClick={() => step("redo")}
      >
        <Redo2 />
      </IconButton>
      <IconButton label="History" pressed={historyOpen} onClick={onHistory}>
        <History />
      </IconButton>
      <span className="ml-auto flex items-center gap-1">
        {selected && !readOnly && (
          <Segmented
            label="Viewport"
            value={
              VIEWPORTS.find(
                (v) =>
                  v.width === selected.width && v.height === selected.height
              )?.id
            }
            onChoose={(id) => {
              const v = VIEWPORTS.find((viewport) => viewport.id === id)!
              onViewport(v.width, v.height)
            }}
            options={VIEWPORTS.map(
              ({ id, label, icon: Icon, width, height }) => ({
                id,
                label,
                title: `${label} · ${width}×${height}`,
                icon: <Icon aria-hidden />,
              })
            )}
          />
        )}
        <Zoom onHold={onHold} onFit={onFit} />
      </span>
    </div>
  )
}
