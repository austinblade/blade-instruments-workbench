import { createFileRoute } from "@tanstack/react-router"

import { FrontDoor } from "@/modules/conversation"
import { useRequestedSession } from "@/modules/sessions"

function FrontDoorRoute() {
  const requested = useRequestedSession()
  return (
    <FrontDoor
      requestedProject={requested.project}
      requestedCount={requested.count}
      browseSignal={requested.browseCount}
    />
  )
}

export const Route = createFileRoute("/_app/")({
  component: FrontDoorRoute,
})
