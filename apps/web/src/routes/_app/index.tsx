import { createFileRoute } from "@tanstack/react-router"

import { EmptyDocument } from "@/modules/sessions"

export const Route = createFileRoute("/_app/")({
  component: EmptyDocument,
})
