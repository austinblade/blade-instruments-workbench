import { createFileRoute } from "@tanstack/react-router"

// Unknown paths. Not a root notFoundComponent: the root renders into the shell.
export const Route = createFileRoute("/_app/$")({
  component: () => <h1 data-testid="page">not found</h1>,
})
