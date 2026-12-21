import { expect } from "vitest"
import { userEvent } from "vitest/browser"

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

export function promptItem(text: string) {
  const items = [
    ...document.querySelectorAll<HTMLElement>("[data-item=prompt]"),
  ]
  const match = items.find((el) => el.textContent?.includes(text))
  if (!match) throw new Error(`No Prompt reading "${text}"`)
  return match
}

export function promptButton(text: string, label: string) {
  const button = promptItem(text).querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`
  )
  if (!button) throw new Error(`No "${label}" button on Prompt "${text}"`)
  return button
}

export const currentSessionId = () =>
  document.querySelector<HTMLElement>("[data-document=session]")?.dataset
    .session

export const promptTexts = () =>
  [...document.querySelectorAll<HTMLElement>("[data-prompt-text]")].map(
    (el) => el.textContent ?? ""
  )

export const openSessionMenu = async () => {
  const trigger = document.querySelector<HTMLButtonElement>(
    "[data-session-menu]"
  )
  if (!trigger) throw new Error("No Session menu trigger")
  await userEvent.click(trigger)
  await poll(() => Boolean(document.querySelector("[role=menu]"))).toBe(true)
}

export const menuItem = (name: RegExp | string) => {
  const items = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")]
  const match = items.find((el) =>
    typeof name === "string"
      ? el.textContent?.includes(name)
      : name.test(el.textContent ?? "")
  )
  if (!match) throw new Error(`No menu item matching ${String(name)}`)
  return match
}

export const openForksSubmenu = async () => {
  await openSessionMenu()
  const trigger = menuItem("Forks")
  await userEvent.hover(trigger)
  await userEvent.click(trigger)
  await poll(() => document.querySelectorAll("[role=menu]").length >= 2).toBe(
    true
  )
}

export const activeSubmenu = () =>
  [...document.querySelectorAll<HTMLElement>("[role=menu]")].at(-1)!
