import { MessagesSquareIcon, PanelLeftIcon } from "lucide-react"
import { useMemo, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { ResizablePanelGroup } from "@/components/ui/resizable"
import { SidePanelContent } from "@/components/ui/side-panel"
import {
  WorkbenchHandle,
  WorkbenchMain,
  WorkbenchPanel,
  WorkbenchProvider,
  useWorkbench,
} from "@/components/ui/workbench"
import { Reconnecting } from "@/modules/connection"

import { RailChrome, RailFooter } from "./rail-chrome"
import { SearchPaletteProvider } from "./search-palette"
import { WorkbenchShortcuts } from "./shortcuts"

/**
 * The Workbench: the Rail on the left and the Document in the middle
 * (apps/web/CONTEXT.md), drawn by Blade Instruments UI's Workbench. The
 * Rail is one View with no activity bar; the Canvas (Blade Instruments UI's
 * aside) has no Views yet, so it draws nothing.
 */
export function WorkbenchFrame({
  rail,
  children,
}: {
  rail: ReactNode
  children: ReactNode
}) {
  const views = useMemo(
    () => [
      {
        id: "rail",
        label: "Rail",
        icon: <MessagesSquareIcon />,
        content: (
          <SidePanelContent>
            {/* The scroll area grows to its content's width; zero, then the
                full width, keeps the Rail to its column so long names truncate. */}
            <nav aria-label="Rail" data-rail className="w-0 min-w-full">
              {rail}
            </nav>
          </SidePanelContent>
        ),
      },
    ],
    [rail]
  )
  return (
    <WorkbenchProvider views={views} hideEmpty overlayBelow={768}>
      <SearchPaletteProvider>
        <WorkbenchShortcuts />
        <div className="flex h-dvh w-full overflow-hidden bg-background">
          <ResizablePanelGroup className="min-w-0 flex-1">
            <WorkbenchPanel
              side="left"
              defaultSize={288}
              minSize={200}
              header={<RailChrome />}
              footer={<RailFooter />}
            />
            <WorkbenchHandle side="left" />
            <WorkbenchMain minSize={320}>
              <main className="flex h-full min-h-0 flex-col">
                <ShowRail />
                <Reconnecting />
                <div className="min-h-0 flex-1">{children}</div>
              </main>
            </WorkbenchMain>
            <WorkbenchHandle side="right" />
            <WorkbenchPanel side="right" defaultSize={320} minSize={200} />
          </ResizablePanelGroup>
        </div>
      </SearchPaletteProvider>
    </WorkbenchProvider>
  )
}

/** While the Rail is hidden, the way to bring it back. */
function ShowRail() {
  const { open, toggle } = useWorkbench()
  if (open.left) return null
  return (
    <div className="flex h-10 shrink-0 items-center px-2">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Show the Rail"
        onClick={() => toggle("left")}
      >
        <PanelLeftIcon />
      </Button>
    </div>
  )
}
