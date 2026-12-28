import { useLocation } from "@tanstack/react-router"
import { MessagesSquareIcon, PanelLeftIcon, PanelRightIcon } from "lucide-react"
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

import {
  CanvasRegistryProvider,
  CanvasTabsContext,
  ShowAskedView,
  toWorkbenchViews,
  useDocumentCanvasState,
  useOptionalCanvasRegistry,
} from "./canvas"
import { keepRefused } from "./canvas-storage"
import { RailChrome, RailFooter, TrafficLights } from "./rail-chrome"
import { SearchPaletteProvider } from "./search-palette"
import { WorkbenchShortcuts } from "./shortcuts"

/**
 * The Workbench: the Rail on the left, the Document in the middle, and the
 * tabbed Canvas on the right (apps/web/CONTEXT.md), drawn by Blade Instruments
 * UI's Workbench. When the active Document offers no Canvas Views, the Canvas
 * stays hidden (`hideEmpty`).
 */
export function WorkbenchFrame({
  rail,
  children,
}: {
  rail: ReactNode
  children: ReactNode
}) {
  const existing = useOptionalCanvasRegistry()
  const inner = <WorkbenchShell rail={rail}>{children}</WorkbenchShell>
  return existing ? (
    inner
  ) : (
    <CanvasRegistryProvider>{inner}</CanvasRegistryProvider>
  )
}

function WorkbenchShell({
  rail,
  children,
}: {
  rail: ReactNode
  children: ReactNode
}) {
  const pathname = useLocation({ select: (l) => l.pathname })
  const registry = useOptionalCanvasRegistry()
  const canvasViews = registry?.views ?? []
  const docCanvas = useDocumentCanvasState(pathname)

  const { tabs, openTab } = docCanvas
  const canvasTabs = useMemo(
    () => ({ ids: tabs.ids, open: openTab }),
    [tabs, openTab]
  )
  const mayClose = (id: string) =>
    canvasViews.find((view) => view.id === id)?.close?.() ?? true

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
      ...toWorkbenchViews(canvasViews),
    ],
    [rail, canvasViews]
  )

  return (
    <WorkbenchProvider
      views={views}
      mode={{ right: "tabs" }}
      open={{ right: docCanvas.open }}
      tabs={{ right: docCanvas.tabs }}
      onOpenChange={docCanvas.onOpenChange}
      onTabsChange={(side, next) =>
        docCanvas.onTabsChange(side, keepRefused(tabs, next, mayClose))
      }
      hideEmpty
      overlayBelow={768}
    >
      <SearchPaletteProvider>
        <CanvasTabsContext value={canvasTabs}>
          <WorkbenchShortcuts />
          <ShowAskedView />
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
                  <DocumentBar />
                  <Reconnecting />
                  <div className="min-h-0 flex-1">{children}</div>
                </main>
              </WorkbenchMain>
              <WorkbenchHandle side="right" />
              <WorkbenchPanel
                side="right"
                defaultSize={420}
                minSize={240}
                // Past half the window: the Document's own minimum is what
                // stops it.
                maxSize="80%"
                keepMounted
                actions={<HideCanvas />}
              />
            </ResizablePanelGroup>
          </div>
        </CanvasTabsContext>
      </SearchPaletteProvider>
    </WorkbenchProvider>
  )
}

/**
 * Top bar of the Document when either the Rail or the Canvas needs a toggle
 * button to bring it back. Renders nothing while the Rail is open and the
 * Canvas is either open or has no Views.
 */
function DocumentBar() {
  const { open, hidden, toggle } = useWorkbench()
  const showRail = !open.left
  const showCanvas = !hidden.right && !open.right
  if (!showRail && !showCanvas) return null
  return (
    <div className="app-drag flex h-10 shrink-0 items-center gap-1 px-2">
      {showRail && (
        <>
          <TrafficLights />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Show the Rail"
            className="app-no-drag"
            onClick={() => toggle("left")}
          >
            <PanelLeftIcon />
          </Button>
        </>
      )}
      {showCanvas && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Show the Canvas"
          className="app-no-drag ml-auto"
          onClick={() => toggle("right")}
        >
          <PanelRightIcon />
        </Button>
      )}
    </div>
  )
}

/** At the top-right of the Canvas tab strip, so the toggle stays in place. */
function HideCanvas() {
  const { open, toggle } = useWorkbench()
  if (!open.right) return null
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Hide the Canvas"
      onClick={() => toggle("right")}
    >
      <PanelRightIcon />
    </Button>
  )
}
