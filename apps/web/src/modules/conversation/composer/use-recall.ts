import type { ConversationItem } from "@workbench/host-api"
import { useMemo, useRef, useState, type KeyboardEvent } from "react"

import { draftFrom } from "./attaching"
import { recallable, step, type Recalled } from "./recall"
import type { Drafts } from "./use-drafts"

/**
 * ↑ in an empty Composer brings back this Session's last Prompt, with what
 * it carried; ↑ again goes further back, ↓ comes forward, and past the
 * newest the Composer is empty again. Once I change what came back, it is
 * mine: the arrows move in my text.
 */
export function useRecall({
  read,
  items,
  text,
  drafts,
  write,
}: {
  /** An Attachment's content, by its id, as the Host keeps it. */
  read: (attachmentId: string) => Promise<string>
  items: readonly ConversationItem[]
  text: string
  drafts: Drafts
  write: (text: string, caret: number) => void
}) {
  const prompts = useMemo(() => recallable(items), [items])
  /** The Prompt showing, newest 0, and the text it came back as. */
  const [shown, setShown] = useState<{ at: number; text: string }>()
  /** The last Prompt asked for: a slower one's attachments don't land. */
  const asked = useRef(0)
  const recalling = shown !== undefined && shown.text === text

  const show = async (at: number, prompt?: Recalled) => {
    const ask = ++asked.current
    setShown(prompt && { at, text: prompt.text })
    write(prompt?.text ?? "", prompt?.text.length ?? 0)
    drafts.clear()
    const carried = await Promise.all(
      (prompt?.attachments ?? []).map(async (a) =>
        draftFrom(a, await read(a.id))
      )
    )
    if (ask === asked.current) drafts.restore(carried)
  }

  return {
    /** Whether the Composer shows a Prompt as it came back. */
    recalling,
    /** Where it is among them, as the Composer says it. */
    place: recalling ? `${shown.at + 1} of ${prompts.length}` : undefined,
    /** Handle a key in the field: whether it was recall's. */
    keyDown(event: Pick<KeyboardEvent, "key" | "preventDefault">) {
      const { key } = event
      if (key !== "ArrowUp" && key !== "ArrowDown") return false
      const empty = text === "" && !drafts.drafts.length
      const from = recalling ? shown.at : empty ? -1 : undefined
      const to =
        from === undefined ? undefined : step(from, key, prompts.length)
      if (to === undefined) return false
      event.preventDefault()
      void show(to, prompts[to])
      return true
    },
  }
}
