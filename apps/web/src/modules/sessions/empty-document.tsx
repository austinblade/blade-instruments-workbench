import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"

import { useNewSession } from "./new-session"

/** The Document with no Session open. */
export function EmptyDocument() {
  const newSession = useNewSession()
  return (
    <Empty className="h-full" data-document="empty">
      <EmptyHeader>
        <EmptyTitle>Ask an Agent to do something</EmptyTitle>
        <EmptyDescription>
          A Session runs in a Project on this Host, and keeps running when you
          close the window.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={() => newSession()}>
          New Session <Kbd>⌘N</Kbd>
        </Button>
      </EmptyContent>
    </Empty>
  )
}
