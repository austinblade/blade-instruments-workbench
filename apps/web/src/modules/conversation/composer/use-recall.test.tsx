import type { ConversationItem } from "@workbench/host-api"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import { renderHook } from "vitest-browser-react"

import { useDrafts } from "./use-drafts"
import { useRecall } from "./use-recall"

/*
 * The Composer's recall, without the Composer: its text and its drafts,
 * and Attachments the Host reads back when a test lets it.
 */

const image = (name: string) => ({
  id: name,
  name,
  kind: "image" as const,
  mimeType: "image/png",
  size: 4,
})
const prompt = (text: string, ...names: string[]): ConversationItem => ({
  kind: "prompt",
  text,
  ...(names.length && { attachments: names.map(image) }),
})

/** The Host's reads, each waiting until the test lets it answer. */
function slowReads() {
  const waiting = new Map<string, () => void>()
  return {
    read: (id: string) =>
      new Promise<string>((done) => waiting.set(id, () => done("iVBORw==="))),
    let: (id: string) => waiting.get(id)?.(),
  }
}

async function recallOver(
  items: ConversationItem[],
  read = (_: string) => Promise.resolve("iVBORw===")
) {
  const { result, act } = await renderHook(() => {
    const [text, setText] = useState("")
    const [caret, setCaret] = useState(0)
    const drafts = useDrafts(undefined)
    const write = (next: string, at: number) => {
      setText(next)
      setCaret(at)
    }
    const recall = useRecall({ read, items, text, drafts, write })
    return { text, caret, drafts, recall, setText }
  })
  const press = (key: string) =>
    act(() => void result.current.recall.keyDown({ key, preventDefault() {} }))
  const attached = () => result.current.drafts.drafts.map((d) => d.name)
  return { result, act, press, attached }
}

describe("useRecall", () => {
  it("puts the caret after what came back", async () => {
    const { result, press } = await recallOver([prompt("Run the tests")])
    await press("ArrowUp")
    expect(result.current.caret).toBe("Run the tests".length)
  })

  it("leaves what I've attached alone", async () => {
    const { result, act, press, attached } = await recallOver([prompt("Look")])
    await act(() =>
      result.current.drafts.restore([
        { ...image("mine.png"), data: "", size: 4 },
      ])
    )
    await press("ArrowUp")
    expect(result.current.text).toBe("")
    expect(attached()).toEqual(["mine.png"])
  })

  it("takes away what the last one carried", async () => {
    const { press, attached } = await recallOver([
      prompt("Look", "a.png"),
      prompt("Again"),
    ])
    await press("ArrowUp")
    await press("ArrowUp")
    await expect.poll(attached).toEqual(["a.png"])
    await press("ArrowDown")
    await expect.poll(attached).toEqual([])
  })

  it("lands only the last one's attachments, however slow the first", async () => {
    const reads = slowReads()
    const { act, press, attached } = await recallOver(
      [prompt("Look", "a.png"), prompt("Again", "b.png")],
      reads.read
    )
    await press("ArrowUp")
    await press("ArrowUp")
    await act(() => {
      reads.let("a.png")
      reads.let("b.png")
    })
    await expect.poll(attached).toEqual(["a.png"])
    await new Promise((later) => setTimeout(later, 50))
    expect(attached()).toEqual(["a.png"])
  })
})
