import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PanelLeftIcon,
  SearchIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { useWorkbench } from "@/components/ui/workbench"
import { SettingsButton } from "@/modules/settings"

import { useHistoryNavigation } from "./history"
import { useSearchPalette } from "./search-palette"

/**
 * The Rail's top row, which is the window's: room for macOS's traffic
 * lights, hiding the Rail, then search, back and forward.
 */
export function RailChrome() {
  const { toggle } = useWorkbench()
  const search = useSearchPalette()
  const { canBack, canForward, back, forward } = useHistoryNavigation()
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
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Search"
        onClick={search.open}
      >
        <SearchIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Back"
        disabled={!canBack}
        onClick={back}
      >
        <ArrowLeftIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Forward"
        disabled={!canForward}
        onClick={forward}
      >
        <ArrowRightIcon />
      </Button>
    </div>
  )
}

/** The Rail's foot: opens Settings. */
export function RailFooter() {
  return (
    <div className="flex h-12 items-center px-2">
      <SettingsButton />
    </div>
  )
}
