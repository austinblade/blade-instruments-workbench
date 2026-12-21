import type {
  ConversationItem,
  ModelChoice,
  Status,
  Waiting,
} from "@workbench/host-api"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { useHost, useModels, useSessions } from "@/modules/connection"

import { AttachmentChip } from "../attachment-chip"
import { ModelControls } from "../model-controls"
import { takeComposerSeed } from "../rework-handoff"
import { AddMenu } from "./add-menu"
import { draftFrom, sent } from "./attaching"
import { useDropZone } from "./drop-zone"
import { Completions, useCompletions } from "./completions"
import { useDrafts, type Drafts } from "./use-drafts"
import { useRecall } from "./use-recall"

/**
 * Where I write a Prompt, attach to it, and choose what it runs on. While
 * the Agent works, ↵ steers it and ⌥↵ queues the Prompt for when the Run
 * settles; esc stops the Run, and what was waiting comes back here. A Run
 * blocked on a Question is still going: it can be steered and stopped.
 * ↑ in it empty brings back the Session's earlier Prompts, from `items`.
 */
export function Composer({
  sessionId,
  status,
  model,
  items,
}: {
  sessionId: string
  status: Status
  model: ModelChoice | null
  items: readonly ConversationItem[]
}) {
  const host = useHost()
  const field = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState("")
  const [caret, setCaret] = useState(0)
  /** Where the caret goes once `text` is drawn, after a change of mine. */
  const moveCaret = useRef<number>(undefined)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const runsOn = useRunsOn(model)
  const project = useProject(sessionId)
  const drafts = useDrafts(runsOn)
  const drop = useDropZone((files) => void drafts.add(files))

  useEffect(() => {
    const seed = takeComposerSeed(sessionId)
    if (!seed) return
    setText(seed.text)
    if (seed.drafts.length) drafts.restore(seed.drafts)
    field.current?.focus()
  }, [sessionId])
  const working = status !== "idle"
  const canSend = !busy && (text.trim() !== "" || drafts.drafts.length > 0)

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
      const carries = drafts.drafts.map(sent)
      await host.prompt(
        sessionId,
        text.trim(),
        working ? waiting : undefined,
        carries
      )
      setText("")
      drafts.clear()
    })
  }

  const stop = () =>
    act(async () => {
      const returned = await host.stopRun(sessionId)
      if (!returned.length) return
      setText((draft) =>
        [...returned.map((p) => p.text), draft.trim()]
          .filter(Boolean)
          .join("\n\n")
      )
      const carried = returned.flatMap((p) => p.attachments)
      drafts.restore(
        await Promise.all(
          carried.map(async (a) =>
            draftFrom(a, await host.readAttachment(sessionId, a.id))
          )
        )
      )
    })

  /** Write `next` in the field, with the caret at `at`, and keep the focus. */
  const write = (next: string, at: number) => {
    setText(next)
    setCaret(at)
    moveCaret.current = at
    field.current?.focus()
  }
  useLayoutEffect(() => {
    if (moveCaret.current === undefined) return
    field.current?.setSelectionRange(moveCaret.current, moveCaret.current)
    moveCaret.current = undefined
  }, [text])

  /** Type `typed` at the caret, as if I had. */
  const insert = (typed: string) =>
    write(
      text.slice(0, caret) + typed + text.slice(caret),
      caret + typed.length
    )

  const recall = useRecall({
    read: (id) => host.readAttachment(sessionId, id),
    items,
    text,
    drafts,
    write,
  })
  const completions = useCompletions({
    sessionId,
    project,
    text,
    // A Prompt as it came back opens no list: I'm not writing it.
    caret: recall.recalling ? 0 : caret,
    write,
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
    } else if (event.key === "Backspace" && text === "") {
      drafts.removeLast()
    }
  }

  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files]
    // Text pasted is the field's; only files are attached.
    if (!files.length) return
    event.preventDefault()
    void drafts.add(files)
  }

  return (
    <form
      aria-label="Composer"
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      {...drop.handlers}
      className="flex flex-col gap-2"
    >
      <div className="relative">
        <Completions completions={completions} project={project} />
        <InputGroup
          data-dropping={drop.over || undefined}
          className="data-dropping:border-dashed data-dropping:border-ring data-dropping:bg-paper-well"
        >
          <Attached drafts={drafts} />
          <InputGroupTextarea
            ref={field}
            aria-label="Prompt"
            placeholder={working ? "Steer the Agent…" : "Ask the Agent…"}
            rows={3}
            value={text}
            {...completions.field}
            onChange={(event) => {
              setText(event.target.value)
              setCaret(event.target.selectionStart)
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyDown={(event) =>
              completions.keyDown(event) || recall.keyDown(event)
            }
            onPaste={onPaste}
          />
        </InputGroup>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AddMenu
          images={runsOn?.images ?? true}
          attach={(files) => void drafts.add(files)}
          mention={() => insert("@")}
          skill={() => write(text.startsWith("/") ? text : `/${text}`, 1)}
        />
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
      <Note
        says={error ?? drafts.refused}
        working={working}
        recalling={recall.place}
      />
    </form>
  )
}

/** What the Composer will attach, each with its Remove. */
function Attached({ drafts }: { drafts: Drafts }) {
  if (!drafts.drafts.length) return null
  return (
    <InputGroupAddon
      align="block-start"
      aria-label="Attached"
      className="flex-wrap px-2"
    >
      {drafts.drafts.map((draft, i) => (
        <AttachmentChip
          key={`${draft.name}-${i}`}
          attachment={draft}
          picture={
            draft.kind === "image"
              ? `data:${draft.mimeType};base64,${draft.data}`
              : undefined
          }
          remove={() => drafts.remove(i)}
        />
      ))}
    </InputGroupAddon>
  )
}

/**
 * Under the Composer: why something failed or wasn't attached; or else
 * where I am in the Prompts I am recalling; or else, while the Agent works,
 * what the keys do.
 */
function Note({
  says,
  working,
  recalling,
}: {
  says?: string
  working: boolean
  recalling?: string
}) {
  if (says)
    return (
      <p role="alert" className="text-small text-destructive">
        {says}
      </p>
    )
  if (recalling)
    return (
      <p data-recalling className="text-small text-muted-foreground">
        <Kbd>↑</Kbd> earlier · <Kbd>↓</Kbd> later · {recalling}
      </p>
    )
  if (!working) return null
  return (
    // The buttons say their keys too, so a narrow Composer drops it.
    <p className="hidden text-small text-muted-foreground sm:block">
      <Kbd>↵</Kbd> steers now · <Kbd>⌥↵</Kbd> queues for when the Run settles
    </p>
  )
}

/** The Model `model` names, as the Host lists it, once it has. */
function useRunsOn(model: ModelChoice | null) {
  const models = useModels().catalog?.models ?? []
  return models.find(
    (m) => m.providerId === model?.providerId && m.id === model?.modelId
  )
}

/** The Project a Session works in. */
function useProject(sessionId: string) {
  return useSessions().find((s) => s.id === sessionId)?.project
}
