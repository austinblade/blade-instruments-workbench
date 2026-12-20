import type { ReactNode } from "react"

import { ResizablePanelGroup } from "@/components/ui/resizable"
import {
  WorkbenchHandle,
  WorkbenchMain,
  WorkbenchPanel,
  WorkbenchProvider,
  WorkbenchRail,
} from "@/components/ui/workbench"

/**
 * The Workbench: the Rail on the left, the Document in the middle and the
 * Aside on the right (apps/web/CONTEXT.md), drawn by Blade Instruments UI's
 * Workbench. Phase 1 has no Views yet, so both sides draw nothing.
 */
export function WorkbenchFrame({ children }: { children: ReactNode }) {
  return (
    <WorkbenchProvider views={[]} hideEmpty overlayBelow={768}>
      <div className="flex h-dvh w-full overflow-hidden bg-background">
        <WorkbenchRail side="left" />
        <ResizablePanelGroup className="min-w-0 flex-1">
          <WorkbenchPanel side="left" defaultSize={240} minSize={160} />
          <WorkbenchHandle side="left" />
          <WorkbenchMain minSize={160}>{children}</WorkbenchMain>
          <WorkbenchHandle side="right" />
          <WorkbenchPanel side="right" defaultSize={320} minSize={200} />
        </ResizablePanelGroup>
      </div>
    </WorkbenchProvider>
  )
}
