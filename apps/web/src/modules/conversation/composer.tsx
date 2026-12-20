import type { Status, Waiting } from "@workbench/host-api"
import { useState, type FormEvent, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useHost } from "@/modules/connection"

/**
 * Where I write a Prompt. While the Agent works, ↵ steers it and ⌥↵ queues
 * the Prompt for when the Run settles; esc stops the Run, and what was
 * waiting comes back here.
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
  const [busy, setBusy] = useState(false)
  const working = status === "working"
  const canSend = !busy && text.trim() !== ""

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (failed) {
      setError((failed as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const send = (waiting: Waiting = "steer") => {
    if (!canSend) return
    return act(async () => {
      await host.prompt(sessionId, text.trim(), working ? waiting : undefined)
      setText("")
    })
  }

  const stop = () =>
    act(async () => {
      const returned = await host.stopRun(sessionId)
      if (returned.length)
        setText((draft) =>
          [...returned, draft.trim()].filter(Boolean).join("\n\n")
        )
    })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void send()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "Escape" && working) {
      event.preventDefault()
      void stop()
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      void send(event.altKey ? "queue" : "steer")
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      className="flex flex-col gap-2"
    >
      <Textarea
        aria-label="Prompt"
        placeholder={working ? "Steer the Agent…" : "Ask the Agent…"}
        rows={3}
        className="resize-none"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-small text-muted-foreground">
          {error ?? (
            // The buttons say their keys too, so a narrow Composer drops it.
            <span className="hidden sm:inline">
              {working ? (
                <>
                  <Kbd>↵</Kbd> steers now · <Kbd>⌥↵</Kbd> queues for when the
                  Run settles
                </>
              ) : (
                "↵ sends, ⇧↵ starts a new line."
              )}
            </span>
          )}
        </p>
        {working && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => void stop()}
            >
              Stop <Kbd>esc</Kbd>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canSend}
              onClick={() => void send("queue")}
            >
              Queue <Kbd>⌥↵</Kbd>
            </Button>
          </>
        )}
        <Button type="submit" size="sm" disabled={!canSend} pending={busy}>
          {working ? "Steer" : "Send"} <Kbd>↵</Kbd>
        </Button>
      </div>
    </form>
  )
}
