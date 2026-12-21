import { useEffect } from "react"

import { useSettings } from "@/modules/settings"

import { useHistoryNavigation } from "./history"

/**
 * Global Workbench shortcuts that don't live inside a single feature:
 * `⌘,` toggles Settings; `⌘[` and `⌘]` step back and forward through
 * visited Sessions and views. (`⌘K` lives in SearchPaletteProvider, `⌘N`
 * in NewSessionProvider, `⌘B` in WorkbenchProvider.)
 */
export function WorkbenchShortcuts() {
  const settings = useSettings()
  const { back, forward } = useHistoryNavigation()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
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
  }, [settings, back, forward])

  return null
}
