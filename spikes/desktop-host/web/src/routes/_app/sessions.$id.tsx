import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/sessions/$id")({ component: Session })

function Session() {
  const { id } = Route.useParams()
  return <h1 data-testid="page">session {id}</h1>
}
