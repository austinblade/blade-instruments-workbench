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
  type ReactNode,
} from "react"

import { Kbd } from "@/components/ui/kbd"
import { useHost, useModels, useSessions } from "@/modules/connection"

import { ModelControls } from "../model-controls"
import { takeComposerSeed } from "../rework-handoff"
import { draftFrom, sent } from "./attaching"
import { useCompletions } from "./completions"
import { ComposerField } from "./composer-field"
import { useDropZone } from "./drop-zone"
import { offerComposer } from "./reach"
import { useDrafts } from "./use-drafts"
import { useRecall } from "./use-recall"
import { useSuggestion } from "./use-suggestion"

/**
 * Where I write a Prompt, attach to it, and choose what it runs on. While
 * the Agent works, ↵ queues the Prompt for when the Run settles (⌥↵ steers
 * now); esc stops the Run, and what was waiting comes back here. A Run
 * blocked on a Question is still going: it can be queued, steered and stopped.
 * ↑ in it empty brings back the Session's earlier Prompts, from `items`.
 * Empty, it offers the Session's Suggested Prompt, `suggested`, which Tab
 * takes (use-suggestion.ts).
 * `onSent` hears each Prompt the Host took. `aside` goes on the right of
 * the model picker, beneath the field.
 */
export function Composer({
  sessionId,
  status,
  model,
  items,
  suggested,
  onSent,
  aside,
  compactable,
}: {
  sessionId: string
  status: Status
  model: ModelChoice | null
  items: readonly ConversationItem[]
  suggested?: string
  /** Whether the Session has a context /compact could compact now. */
  compactable?: boolean
  onSent?: () => void
  aside?: ReactNode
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
  const { project, agent } = useSession(sessionId)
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
  const hasContent = text.trim() !== "" || drafts.drafts.length > 0
  const canSend = !busy && hasContent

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

  const send = (waiting: Waiting = "queue") => {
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
      onSent?.()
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

  // What a View beside the Session reaches this Composer by (reach.ts).
  const reached = useRef({ attach: drafts.add, stop })
  useEffect(() => {
    reached.current = { attach: drafts.add, stop }
  })
  useEffect(
    () =>
      offerComposer(sessionId, {
        attach: (files) => void reached.current.attach(files),
        stop: () => reached.current.stop(),
      }),
    [sessionId]
  )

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
  const suggestion = useSuggestion({
    offered: suggested,
    empty: text === "" && !drafts.drafts.length,
    working,
    write,
  })
  const completions = useCompletions({
    sessionId,
    project,
    text,
    // A Prompt as it came back opens no list: I'm not writing it.
    caret: recall.recalling ? 0 : caret,
    write,
    compactable,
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
      void send(event.altKey ? "steer" : "queue")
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
      <ComposerField
        field={field}
        project={project}
        drafts={drafts}
        dropping={drop.over}
        completions={completions}
        add={{
          images: runsOn?.images ?? true,
          mention: () => insert("@"),
          skill: () => write(text.startsWith("/") ? text : `/${text}`, 1),
        }}
        send={{
          label: "Send",
          disabled: !canSend,
          pending: busy,
          hint: working ? "Queue (↵) · Steer now (⌥↵)" : undefined,
        }}
        // Until I write, the one button stops the Run; then it queues.
        stop={working && !hasContent ? () => void stop() : undefined}
        aria-label="Prompt"
        placeholder={
          suggestion.shown ??
          `Ask ${agent ?? "the Agent"}… @ for files, / for skills`
        }
        data-suggested={suggestion.shown}
        trailing={
          suggestion.shown !== undefined && (
            <Kbd title="Tab takes the suggestion">Tab</Kbd>
          )
        }
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setCaret(event.target.selectionStart)
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onKeyDown={(event) =>
          completions.keyDown(event) ||
          recall.keyDown(event) ||
          suggestion.keyDown(event)
        }
        onPaste={onPaste}
      />
      <div className="flex min-w-0 items-center gap-1">
        <ModelControls
          sessionId={sessionId}
          current={model}
          failed={setError}
          compact
        />
        <div className="ml-auto flex shrink-0 items-center gap-1">{aside}</div>
      </div>
      <Note says={error ?? drafts.refused} recalling={recall.place} />
    </form>
  )
}

/**
 * Under the Composer: why something failed or wasn't attached; or else
 * where I am in the Prompts I am recalling.
 */
function Note({ says, recalling }: { says?: string; recalling?: string }) {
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
  return null
}

/** The Model `model` names, as the Host lists it, once it has. */
function useRunsOn(model: ModelChoice | null) {
  const models = useModels().catalog?.models ?? []
  return models.find(
    (m) => m.providerId === model?.providerId && m.id === model?.modelId
  )
}

/** The Project a Session works in, and the Named Agent it is, if one. */
function useSession(sessionId: string) {
  const session = useSessions().find((s) => s.id === sessionId)
  return { project: session?.project, agent: session?.agent }
}
