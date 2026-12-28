import { expect } from "vitest"
import { page } from "vitest/browser"

import {
  artboard,
  boardWith,
  current,
  editText,
  memo,
  pin,
  probingPage,
  prompts,
  select,
} from "../design-board-view"
import type { Steps } from "../features"

/*
 * Design on the board: what reaches into an Artboard's page, its Tweaks,
 * text edited in place and Design Comments (design-board.ts has the rest).
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 5000 })

export const pageSteps: Steps = (step) => {
  step(
    "the board is showing an Artboard with a {string} Tweak {string} defaulting to {string}",
    (kind: string, key: string, value: string) =>
      boardWith([
        {
          name: "Home",
          html: probingPage(key),
          tweaks: [
            {
              key,
              kind,
              default: value,
              options: [value, "#AD4137", "#2A2B38"],
            },
          ],
        },
      ])
  )
  step("I set {string} to {string}", async (_key: string, value: string) => {
    await select("Home")
    await page
      .getByRole("region", { name: "Tweaks" })
      .getByRole("button", { name: value, exact: true })
      .click()
  })
  step(
    "the page's {string} is {string}",
    async (name: string, value: string) => {
      expect(name).toMatch(/^--tweak-/)
      await poll(() => memo().probes.some((p) => p.css === value)).toBe(true)
    }
  )
  step(
    "the page received a {string} event with accent {string}",
    async (event: string, value: string) => {
      await poll(() =>
        memo().probes.some(
          (p) =>
            p.probe === event &&
            (p.detail as Record<string, unknown>)?.accent === value
        )
      ).toBe(true)
    }
  )
  step(
    "the Design keeps {string} as {string}",
    async (key: string, value: string) => {
      await poll(() => artboard("Home").values?.[key]).toBe(value)
    }
  )
  step(
    "the board is showing an Artboard {string} with a heading {string}",
    (name: string, heading: string) =>
      boardWith([{ name, html: `<h1>${heading}</h1>` }])
  )
  step(
    "the board is showing an Artboard {string} whose heading is written by its script",
    (name: string) =>
      boardWith([
        {
          name,
          html: `<h1 id="t"></h1><script>document.getElementById("t").textContent = "Hel" + "lo"</script>`,
        },
      ])
  )
  step(
    "I edit the heading's text to {string} with the Edit text tool",
    (text: string) => editText("Home", text)
  )
  step(
    "the html of {string} has {string}",
    async (name: string, text: string) => {
      await poll(() => artboard(name).html).toContain(text)
    }
  )
  step("the Session receives no Prompt", async () => {
    await new Promise((later) => setTimeout(later, 200))
    expect(prompts()).toEqual([])
  })
  step(
    "the Session receives a follow-up Prompt asking to change the heading to {string}",
    async (text: string) => {
      await poll(() => prompts().length).toBe(1)
      expect(prompts()[0]).toContain(`After: ${JSON.stringify(text)}`)
      expect(prompts()[0]).toContain("<h1>")
    }
  )
  step(
    "I pin a Design Comment {string} on the heading with Send to Agent on",
    (text: string) => pin("Home", "Hello", text, true)
  )
  step(
    "I pin a Design Comment {string} with Send to Agent off",
    (text: string) => pin("Home", "Home", text, false)
  )
  step(
    "the Design keeps the Design Comment on {string}",
    async (name: string) => {
      await poll(
        () =>
          current().comments.filter((c) => c.artboard === artboard(name).id)
            .length
      ).toBe(1)
    }
  )
  step(
    "the Session receives a follow-up Prompt naming {string}, the heading and {string}",
    async (name: string, text: string) => {
      await poll(() => prompts().length).toBe(1)
      const prompt = prompts()[0]!
      expect(prompt.startsWith(`Design Comment on "${name}"`)).toBe(true)
      expect(prompt).toContain("<h1>")
      expect(prompt).toContain(text)
      expect(prompt).toContain(current().comments[0]!.id)
    }
  )
}
