import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

import { ProviderMark } from "./provider-mark"

const markOf = async (id: string, name: string) => {
  const screen = await render(<ProviderMark id={id} name={name} />)
  const mark = screen.container.querySelector<HTMLElement>("[data-mark]")!
  const found = { kind: mark.dataset.mark, src: mark.getAttribute("src") }
  await screen.unmount()
  return found
}

test("a provider we know wears its logo", async () => {
  const anthropic = await markOf("anthropic", "Anthropic")
  expect(anthropic.kind).toBe("logo")
  expect(anthropic.src).toBeTruthy()
  expect(anthropic.src).not.toBe((await markOf("openai", "OpenAI")).src)
})

test("a provider's other doors wear the same logo", async () => {
  const openai = await markOf("openai", "OpenAI")
  expect(await markOf("openai-codex", "ChatGPT")).toEqual(openai)
  expect(await markOf("claude-bridge", "Claude Code")).toEqual(
    await markOf("anthropic", "Anthropic")
  )
})

test("a provider we don't know wears the first letter of its name", async () => {
  const screen = await render(<ProviderMark id="my-llama" name="Local" />)
  const mark = screen.container.querySelector<HTMLElement>("[data-mark]")!
  expect(mark.dataset.mark).toBe("letter")
  expect(mark.textContent).toBe("L")
})
