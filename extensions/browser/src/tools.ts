import type { BrowserAct, BrowserAsk } from "@workbench/host-api"

import { toAddress } from "./address.ts"
import { named } from "./describe.ts"
import { LONGEST_WAIT } from "./manifest.ts"

/*
 * What the Agent asked for, checked: an Agent can send anything, so each
 * refusal says what to send instead.
 */

type Input = Readonly<Record<string, unknown>>

export class Refusal extends Error {}

const text = (input: Input, key: string) => {
  const value = input[key]
  return typeof value === "string" ? value : undefined
}

/** Where `browser_navigate` goes. */
export function navigation(input: Input): BrowserAsk {
  const to = text(input, "to")?.trim() ?? ""
  if (to === "back" || to === "forward" || to === "reload")
    return { kind: "go", to }
  const url = toAddress(to)
  if (!url)
    throw new Refusal(
      'Only http(s) addresses open in the Browser. Give one, or "back", "forward" or "reload".'
    )
  return { kind: "open", url }
}

/** What `browser_wait` waits for. */
export function waiting(input: Input): Extract<BrowserAsk, { kind: "wait" }> {
  const asked = typeof input.seconds === "number" ? input.seconds : 10
  const wanted = { text: text(input, "text"), gone: text(input, "gone") }
  const address = text(input, "address")
  return {
    kind: "wait",
    ...(wanted.text ? { text: wanted.text } : {}),
    ...(wanted.gone ? { gone: wanted.gone } : {}),
    ...(address ? { address } : {}),
    seconds: Math.min(LONGEST_WAIT, Math.max(1, asked || 10)),
  }
}

/** What `browser_act` does. */
export function act(input: Input): BrowserAct {
  const action = text(input, "action")
  if (action === "scroll")
    return { action, direction: input.direction === "up" ? "up" : "down" }
  const control = input.control
  if (typeof control !== "number" || !Number.isInteger(control) || control < 1)
    throw new Refusal("Give the control's number, from browser_read.")
  const needs = (key: string) => {
    const value = text(input, key)
    if (value === undefined) throw new Refusal(`${action} needs "${key}".`)
    return value
  }
  switch (action) {
    case "click":
    case "hover":
      return { action, control }
    case "type":
      return { action, control, text: needs("text") }
    case "press":
      return { action, control, key: needs("key") }
    case "select":
      return { action, control, option: needs("option") }
    default:
      throw new Refusal(
        "action is click, type, press, select, hover or scroll."
      )
  }
}

type Control = { readonly name: string; readonly role: string }

/** What the Agent is doing, as the Browser says it: “Clicking “Save””. */
export function doing(act: BrowserAct, control: Control | undefined) {
  const it = control ? named(control) : "the page"
  switch (act.action) {
    case "click":
      return `Clicking ${it}`
    case "hover":
      return `Pointing at ${it}`
    case "type":
      return `Typing into ${it}`
    case "press":
      return `Pressing ${act.key} in ${it}`
    case "select":
      return `Choosing “${act.option}” in ${it}`
    case "scroll":
      return `Scrolling ${act.direction}`
  }
}

/** The same, as a Question says what it wants to do: click “Save”. */
export function wants(act: BrowserAct, control: Control | undefined) {
  const it = control ? named(control) : "the page"
  switch (act.action) {
    case "click":
      return `click ${it}`
    case "hover":
      return `point at ${it}`
    case "type":
      return `type into ${it}`
    case "press":
      return `press ${act.key} in ${it}`
    case "select":
      return `choose “${act.option}” in ${it}`
    case "scroll":
      return "scroll the page"
  }
}
