import { emptyConversation, type Conversation } from "@workbench/host-api"

import {
  MessageScrollerProvider,
  useMessageScroller,
} from "@/components/ui/message-scroller"
import { useConversation, useSessions } from "@/modules/connection"
import { SandboxLock, SandboxWarning, useSandboxView } from "@/modules/sandbox"
import { useChangesView } from "@/modules/source-control"
import { SubagentOf, useSubagentsView } from "@/modules/subagents"
import { useTerminalView } from "@/modules/terminals"

import { Composer } from "./composer/composer"
import { compactable } from "./context-reading"
import { QuestionCard } from "./question"
import { SessionMenu } from "./session-menu"
import { Transcript } from "./transcript"
import { UsageReadout } from "./usage-readout"
import { WaitingPrompts } from "./waiting-prompts"

const NONE: never[] = []

/** A Session's Project, and the branch of the Worktree that is, if it is. */
function useSessionPlace(sessionId: string) {
  const session = useSessions().find((s) => s.id === sessionId)
  return { project: session?.project, branch: session?.worktree?.branch }
}

/**
 * A Session open as the Document: its Conversation, and the composer. The
 * Transcript follows the newest, unless I am reading back; sending a
 * Prompt follows it again.
 */
export function SessionDocument({ sessionId }: { sessionId: string }) {
  return (
    <MessageScrollerProvider autoScroll>
      <Document sessionId={sessionId} />
    </MessageScrollerProvider>
  )
}

function Document({ sessionId }: { sessionId: string }) {
  const conversation = useConversation(sessionId)
  const { project, branch } = useSessionPlace(sessionId)
  const status = conversation?.status ?? "idle"
  useChangesView(project, status, branch)
  useTerminalView(project)
  useSubagentsView(sessionId)
  useSandboxView(sessionId)
  return (
    <section
      aria-label="Session"
      data-document="session"
      data-session={sessionId}
      data-status={conversation ? status : undefined}
      className="flex h-full min-h-0 flex-col"
    >
      <SandboxWarning sessionId={sessionId} />
      <SubagentOf sessionId={sessionId} />
      {conversation ? (
        <Transcript sessionId={sessionId} conversation={conversation} />
      ) : (
        <div className="flex-1" />
      )}
      <Foot sessionId={sessionId} conversation={conversation} />
    </section>
  )
}

/**
 * Beneath the Transcript: the Question the Agent waits on, the Prompts
 * waiting, and the Composer.
 */
function Foot({
  sessionId,
  conversation,
}: {
  sessionId: string
  conversation: Conversation | undefined
}) {
  const { scrollToEnd } = useMessageScroller()
  const status = conversation?.status ?? "idle"
  return (
    <div className="mx-auto w-full max-w-column shrink-0 px-6 pb-6">
      <QuestionCard
        sessionId={sessionId}
        question={conversation?.question ?? null}
      />
      <WaitingPrompts
        sessionId={sessionId}
        waiting={conversation?.waiting ?? []}
      />
      <Composer
        sessionId={sessionId}
        status={status}
        model={conversation?.model ?? null}
        items={conversation?.items ?? NONE}
        suggested={conversation?.suggested}
        compactable={compactable(conversation)}
        onSent={() => scrollToEnd()}
        aside={
          <>
            <SandboxLock sessionId={sessionId} />
            <UsageReadout
              sessionId={sessionId}
              conversation={conversation ?? emptyConversation}
            />
            <SessionMenu sessionId={sessionId} status={status} />
          </>
        }
      />
    </div>
  )
}
