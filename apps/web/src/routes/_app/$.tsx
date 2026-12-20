import { createFileRoute } from "@tanstack/react-router"

import { Placeholder } from "@/modules/workbench"

// Unknown paths. A splat, not a root notFoundComponent: the root renders
// into the prerendered shell, so it must not depend on the location.
export const Route = createFileRoute("/_app/$")({
  component: () => (
    <Placeholder
      title="Nothing at this address"
      description="This path isn't part of the workbench."
    />
  ),
})
