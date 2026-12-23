import { useRef, useState } from "react"
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

import type { useCompletions } from "./completions"
import { ComposerField } from "./composer-field"
import { useDrafts } from "./use-drafts"

/** No list open: what the Composer completes isn't what's under test. */
const closed = {
  files: { files: [], unmatched: undefined },
  skills: { open: false },
  field: {},
} as unknown as ReturnType<typeof useCompletions>

function Field({
  text,
  stop,
  hint,
}: {
  text: string
  stop?: () => void
  hint?: string
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const drafts = useDrafts(undefined)
  const [value, setValue] = useState(text)
  return (
    <div className="w-96">
      <ComposerField
        field={field}
        project={undefined}
        drafts={drafts}
        dropping={false}
        completions={closed}
        add={{ images: true, mention: () => {}, skill: () => {} }}
        send={{ label: "Send", disabled: false, pending: false, hint }}
        stop={stop}
        aria-label="Prompt"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </div>
  )
}

const heightOf = async (text: string) => {
  const screen = await render(<Field text={text} />)
  const field = screen.getByRole("textbox", { name: "Prompt" })
  await expect.element(field).toBeVisible()
  const height = field.element().getBoundingClientRect().height
  await screen.unmount()
  return height
}

test("the field starts one line high, grows with what I write, and stops at a few lines", async () => {
  const empty = await heightOf("")
  const three = await heightOf("one\ntwo\nthree")
  const many = await heightOf(
    Array.from({ length: 20 }, (_, i) => i).join("\n")
  )
  expect(empty).toBe(40)
  expect(three).toBeGreaterThan(empty)
  expect(many).toBeGreaterThan(three)
  expect(many).toBe(160)
})

test("+ sits on the field's left, and its one button on its right", async () => {
  const screen = await render(<Field text="" />)
  const field = screen
    .getByRole("textbox", { name: "Prompt" })
    .element()
    .getBoundingClientRect()
  const add = screen
    .getByRole("button", { name: "Add to this Prompt" })
    .element()
    .getBoundingClientRect()
  const send = screen
    .getByRole("button", { name: "Send" })
    .element()
    .getBoundingClientRect()
  expect(add.right).toBeLessThanOrEqual(field.left)
  expect(send.left).toBeGreaterThanOrEqual(field.right)
})

test("given stop, the one button stops rather than sends", async () => {
  let stopped = 0
  const screen = await render(<Field text="" stop={() => stopped++} />)
  await expect
    .element(screen.getByRole("button", { name: "Send" }))
    .not.toBeInTheDocument()
  await screen.getByRole("button", { name: "Stop" }).click()
  expect(stopped).toBe(1)
})

test("send's tooltip says which keys send, or what they do now", async () => {
  const plain = await render(<Field text="" />)
  await expect
    .element(plain.getByRole("button", { name: "Send" }))
    .toHaveAttribute("title", "Send (↵)")
  await plain.unmount()
  const working = await render(
    <Field text="next" hint="Queue (↵) · Steer now (⌥↵)" />
  )
  await expect
    .element(working.getByRole("button", { name: "Send" }))
    .toHaveAttribute("title", "Queue (↵) · Steer now (⌥↵)")
})
