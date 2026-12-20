import { useConversation } from "@/modules/connection"

import { Composer } from "./composer"
import { Transcript } from "./transcript"

/** A Session open as the Document: its Conversation, and the composer. */
export function SessionDocument({ sessionId }: { sessionId: string }) {
  const conversation = useConversation(sessionId)
  const status = conversation?.status ?? "idle"
  return (
    <section
      aria-label="Session"
      data-document="session"
      data-session={sessionId}
      data-status={conversation ? status : undefined}
      className="flex h-full min-h-0 flex-col"
    >
      {conversation ? (
        <Transcript conversation={conversation} />
      ) : (
        <div className="flex-1" />
      )}
      <Composer sessionId={sessionId} status={status} />
    </section>
  )
}
