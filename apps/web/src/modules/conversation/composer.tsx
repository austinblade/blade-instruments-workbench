import type { Status } from "@workbench/host-api"
import { useState, type FormEvent, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useHost } from "@/modules/connection"

/**
 * Where I write a Prompt. While the Agent is working it waits: steering
 * and follow-ups come later, and so does stopping.
 */
export function Composer({
  sessionId,
  status,
}: {
  sessionId: string
  status: Status
}) {
  const host = useHost()
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const [sending, setSending] = useState(false)
  const working = status === "working"
  const canSend = !working && !sending && text.trim() !== ""

  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!canSend) return
    setSending(true)
    setError(undefined)
    try {
      await host.prompt(sessionId, text.trim())
      setText("")
    } catch (failed) {
      setError((failed as Error).message)
    } finally {
      setSending(false)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      void send()
    }
  }

  return (
    <form
      onSubmit={send}
      className="mx-auto flex w-full max-w-column shrink-0 flex-col gap-2 px-6 pb-6"
    >
      <Textarea
        aria-label="Prompt"
        placeholder="Ask the Agent…"
        rows={3}
        className="resize-none"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-small text-muted-foreground">
          {error ??
            (working
              ? "The Agent is working. You can send when the Run settles."
              : "↵ sends, ⇧↵ starts a new line.")}
        </p>
        {working && (
          <Button type="button" variant="outline" size="sm" disabled>
            Stop
          </Button>
        )}
        <Button type="submit" size="sm" disabled={!canSend} pending={sending}>
          Send <Kbd>↵</Kbd>
        </Button>
      </div>
    </form>
  )
}
