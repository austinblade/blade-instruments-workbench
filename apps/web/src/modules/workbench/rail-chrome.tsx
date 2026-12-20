import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PanelLeftIcon,
  SearchIcon,
  SettingsIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { useWorkbench } from "@/components/ui/workbench"

/**
 * The Rail's top row, which is the window's: room for macOS's traffic
 * lights, hiding the Rail, then search, back and forward (not built yet).
 */
export function RailChrome() {
  const { toggle } = useWorkbench()
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 px-2">
      <span aria-hidden className="w-16 shrink-0" />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Hide the Rail"
        onClick={() => toggle("left")}
      >
        <PanelLeftIcon />
      </Button>
      <span className="flex-1" />
      <Button variant="ghost" size="icon-sm" aria-label="Search">
        <SearchIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Back">
        <ArrowLeftIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Forward">
        <ArrowRightIcon />
      </Button>
    </div>
  )
}

/** The Rail's foot: settings (not built yet). */
export function RailFooter() {
  return (
    <div className="flex h-12 items-center px-2">
      <Button variant="ghost" size="icon-sm" aria-label="Settings">
        <SettingsIcon />
      </Button>
    </div>
  )
}
