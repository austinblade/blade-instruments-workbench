import { Outlet, createFileRoute } from "@tanstack/react-router"

import { WorkbenchFrame } from "@/modules/workbench"

// The Workbench's frame, in a pathless layout so the root stays bare.
export const Route = createFileRoute("/_app")({
  component: () => (
    <WorkbenchFrame>
      <Outlet />
    </WorkbenchFrame>
  ),
})
