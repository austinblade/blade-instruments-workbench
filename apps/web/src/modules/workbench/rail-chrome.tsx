import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PanelLeftIcon,
  SearchIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { useWorkbench } from "@/components/ui/workbench"
import { SettingsButton, UpdateNotice } from "@/modules/settings"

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
    <div className="app-drag flex h-10 shrink-0 items-center gap-1 px-2">
      <span aria-hidden className="w-16 shrink-0" />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Hide the Rail"
        className="app-no-drag"
        onClick={() => toggle("left")}
      >
        <PanelLeftIcon />
      </Button>
      <span className="flex-1" />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Search"
        className="app-no-drag"
        onClick={search.open}
      >
        <SearchIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Back"
        className="app-no-drag"
        disabled={!canBack}
        onClick={back}
      >
        <ArrowLeftIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Forward"
        className="app-no-drag"
        disabled={!canForward}
        onClick={forward}
      >
        <ArrowRightIcon />
      </Button>
    </div>
  )
}

/** The Rail's foot: opens Settings, and says when an Update is ready. */
export function RailFooter() {
  return (
    <div data-rail-foot className="flex h-12 items-center gap-1 px-2">
      <SettingsButton />
      <span className="flex-1" />
      <UpdateNotice />
    </div>
  )
}
