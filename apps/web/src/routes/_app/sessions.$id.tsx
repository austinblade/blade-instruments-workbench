import { createFileRoute } from "@tanstack/react-router"

import { SessionDocument } from "@/modules/conversation"

export const Route = createFileRoute("/_app/sessions/$id")({
  component: function OpenSession() {
    const { id } = Route.useParams()
    // Keyed, so another Session is a fresh Document, not this one's state.
    return <SessionDocument key={id} sessionId={id} />
  },
})
