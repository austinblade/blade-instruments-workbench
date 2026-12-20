import type { ModelChoice, Status, Waiting } from "@workbench/host-api"
import { useState, type FormEvent, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/textarea"
import { useHost } from "@/modules/connection"

import { ModelControls } from "./model-controls"

/**
 * Where I write a Prompt, and choose what it runs on. While the Agent
 * works, ↵ steers it and ⌥↵ queues the Prompt for when the Run settles;
 * esc stops the Run, and what was waiting comes back here. A Run blocked
 * on a Question is still going: it can be steered and stopped.
 */
export function Composer({
  sessionId,
  status,
  model,
}: {
  sessionId: string
  status: Status
  model: ModelChoice | null
}) {
  const host = useHost()
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const working = status !== "idle"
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
        <ModelControls
          sessionId={sessionId}
          current={model}
          failed={setError}
        />
        <span className="flex-1" />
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
      {(error || working) && (
        <p
          role={error ? "alert" : undefined}
          className={
            error
              ? "text-small text-destructive"
              : // The buttons say their keys too, so a narrow Composer drops it.
                "hidden text-small text-muted-foreground sm:block"
          }
        >
          {error ?? (
            <>
              <Kbd>↵</Kbd> steers now · <Kbd>⌥↵</Kbd> queues for when the Run
              settles
            </>
          )}
        </p>
      )}
    </form>
  )
}
