import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/")({
  component: () => <h1 data-testid="page">home</h1>,
})
