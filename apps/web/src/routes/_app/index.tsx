import { createFileRoute } from "@tanstack/react-router"

import { Placeholder } from "@/modules/workbench"

export const Route = createFileRoute("/_app/")({
  component: () => (
    <Placeholder
      title="Nothing here yet"
      description="The workbench is a skeleton. Its first Feature comes next."
    />
  ),
})
