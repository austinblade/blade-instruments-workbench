import { useEffect } from "react"

import { useSettings } from "@/modules/settings"

import { useCanvas, useOptionalCanvasRegistry } from "./canvas"
import { useHistoryNavigation } from "./history"

function isOptionBackquote(event: KeyboardEvent) {
  return (
    event.altKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    event.code === "Backquote"
  )
}

/**
 * Global Workbench shortcuts that don't live inside a single feature:
 * `⌘,` toggles Settings; `⌘[` and `⌘]` step back and forward through
 * visited Sessions and views; `⌥\`` opens or toggles the Terminal Tab
 * in the Canvas. (`⌘K` lives in SearchPaletteProvider, `⌘N` in
 * NewSessionProvider, `⌘B` in WorkbenchProvider.)
 */
export function WorkbenchShortcuts() {
  const settings = useSettings()
  const { back, forward } = useHistoryNavigation()
  const canvas = useCanvas()
  const registry = useOptionalCanvasRegistry()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isOptionBackquote(event)) {
        if (!registry?.views.some((v) => v.id === "terminal")) return
        event.preventDefault()
        if (canvas.open && canvas.activeTab === "terminal") {
          canvas.setOpen(false)
        } else {
          canvas.show("terminal")
        }
        return
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (event.key === ",") {
        event.preventDefault()
        settings.toggle()
      } else if (event.key === "[") {
        event.preventDefault()
        back()
      } else if (event.key === "]") {
        event.preventDefault()
        forward()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [settings, back, forward, canvas, registry])

  return null
}
