import { TerminalIcon } from "lucide-react"
import { useMemo } from "react"

import { useCanvasView, type CanvasView } from "@/modules/workbench"

import { TerminalView } from "./terminal-view"

/** Offer the Terminal View in the Canvas for the active Session's Project. */
export function useTerminalView(project: string | undefined) {
  const view = useMemo<CanvasView | null>(() => {
    if (!project) return null
    return {
      id: "terminal",
      label: "Terminal",
      icon: <TerminalIcon aria-hidden className="size-4" />,
      shortcut: "⌥`",
      content: <TerminalView project={project} />,
    }
  }, [project])

  useCanvasView(view)
}
