import type { BrowserAsk } from "@workbench/host-client"

import type { Control, Controls } from "./controls.ts"
import { described, type AxNode } from "./controls.ts"
import type { DevTools, Frame } from "./devtools.ts"
import { keyPress } from "./keys.ts"
import {
  choose,
  frameSpot,
  hasFocus,
  intoView,
  spot,
  takesText,
  type Spot,
} from "./on-element.ts"

type Act = Extract<BrowserAsk, { kind: "act" }>["act"]
type Point = { x: number; y: number }

const AGAIN = "Read the page again with browser_read."
const WHY: Record<Exclude<Spot, { at: Point }>["not"], string> = {
  gone: `isn't on the page any more. ${AGAIN}`,
  hidden: `isn't visible, so it can't be used. ${AGAIN}`,
  covered: `has something covering it, such as a dialog. Deal with that first. ${AGAIN}`,
}

/** How the Agent marks what it is about to use: vermilion, as the Workbench. */
const MARK = {
  borderColor: { r: 173, g: 65, b: 55, a: 1 },
  contentColor: { r: 173, g: 65, b: 55, a: 0.12 },
}
const MARKED_MS = 250

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

export type Doing = {
  devtools: DevTools
  controls: Controls
  /** Whether a person can see the Page. */
  shown: boolean
  signal: AbortSignal
}

/**
 * Do one thing on a Page, as a person would, with real input (adr/0015).
 * It is done to the very control that was read, on `site`, or not at all.
 */
export async function perform(doing: Doing, act: Act, site: string) {
  if (act.action === "scroll") return scroll(doing, site, act.direction)
  const control = doing.controls.get(act.control)
  if (!control) throw new Error(`Control ${act.control} is unknown. ${AGAIN}`)
  await same(doing, control, site)
  await use(doing, control, act)
}

type OnControl = Exclude<Act, { action: "scroll" }>

async function use(doing: Doing, control: Control, act: OnControl) {
  switch (act.action) {
    case "click":
      return click(doing, control)
    case "hover":
      return move(doing, await reach(doing, control))
    case "type":
      return type(doing, control, act.text)
    case "press":
      return press(doing, control, act.key)
    case "select":
      return select(doing, control, act.option)
  }
}

/** Refuse unless `control` is still what was read, on the site it was on. */
async function same(
  { devtools, signal }: Doing,
  control: Control,
  site: string
) {
  const it = `“${control.name || control.role}”`
  const frame = (await devtools.frames()).find(
    ({ id, session }) =>
      id === control.frame.id && session === control.frame.session
  )
  if (!frame || frame.site !== site || control.site !== site)
    throw new Error(`${it} ${WHY.gone}`)
  const { nodes } = await devtools
    .send<{ nodes: AxNode[] }>(
      "Accessibility.getPartialAXTree",
      { backendNodeId: control.node, fetchRelatives: false },
      frame.session
    )
    .catch(() => ({ nodes: [] }))
  const node = nodes.find((n) => n.backendDOMNodeId === control.node)
  const now = node && !node.ignored ? described(node) : undefined
  if (!now) throw new Error(`${it} ${WHY.gone}`)
  if (now.name !== control.name || now.role !== control.role)
    throw new Error(`${it} is now “${now.name || now.role}”. ${AGAIN}`)
  if (now.states.includes("disabled")) throw new Error(`${it} is disabled.`)
  signal.throwIfAborted()
}

/** Bring a control into view, and find the point of it to use, once it's still. */
async function reach(doing: Doing, control: Control): Promise<Point> {
  const { devtools, signal } = doing
  await devtools.onElement(control.frame, control.node, intoView)
  await mark(doing, control)
  let last: Point | undefined
  let found: Spot = { not: "hidden" }
  for (let tries = 0; tries < 20; tries++) {
    signal.throwIfAborted()
    found = await locate(devtools, control.frame, control.node)
    if ("at" in found) {
      const { x, y } = found.at
      if (last && Math.abs(last.x - x) < 1 && Math.abs(last.y - y) < 1)
        return found.at
      last = found.at
    } else if (found.not === "gone") break
    else last = undefined
    await sleep(50)
  }
  const why = "not" in found ? WHY[found.not] : "doesn't stop moving."
  throw new Error(`“${control.name || control.role}” ${why}`)
}

/** Where on the Page a click would reach the element, through every frame. */
async function locate(
  devtools: DevTools,
  frame: Frame,
  node: number
): Promise<Spot> {
  let at: Spot = await devtools.onElement(frame, node, spot).catch(() => ({
    not: "gone" as const,
  }))
  for (let in_ = frame; in_.parent && "at" in at; in_ = in_.parent)
    at = await devtools.onElement(
      in_.parent,
      await devtools.frameElement(in_),
      frameSpot,
      at.at.x,
      at.at.y
    )
  return at
}

/** Show a person watching which control is about to be used. */
async function mark({ devtools, shown }: Doing, { node, frame }: Control) {
  if (!shown) return
  await devtools
    .send(
      "Overlay.highlightNode",
      { highlightConfig: MARK, backendNodeId: node },
      frame.session
    )
    .catch(() => {})
  await sleep(MARKED_MS)
  await devtools
    .send("Overlay.hideHighlight", {}, frame.session)
    .catch(() => {})
}

const mouse = (devtools: DevTools, type: string, at: Point, more = {}) =>
  devtools.send("Input.dispatchMouseEvent", { type, ...at, ...more })

const move = ({ devtools }: Doing, at: Point) =>
  mouse(devtools, "mouseMoved", at)

async function click(doing: Doing, control: Control) {
  const { devtools } = doing
  await move(doing, await reach(doing, control))
  // Pointing at it can move it, or open something over it.
  const at = await locate(devtools, control.frame, control.node)
  if ("not" in at)
    throw new Error(`“${control.name || control.role}” ${WHY[at.not]}`)
  const left = { button: "left", clickCount: 1 }
  await mouse(devtools, "mousePressed", at.at, left)
  await mouse(devtools, "mouseReleased", at.at, left)
}

async function type(doing: Doing, control: Control, text: string) {
  const { devtools } = doing
  // Known before it is clicked: clicking a button would press it.
  if (!(await devtools.onElement(control.frame, control.node, takesText)))
    throw new Error(
      `“${control.name || control.role}” doesn't take text. Use click, or select for a list.`
    )
  await click(doing, control)
  await focused(doing, control)
  await key(devtools, "Control+a")
  if (text) await devtools.send("Input.insertText", { text })
  else await key(devtools, "Backspace")
}

async function press(doing: Doing, control: Control, written: string) {
  if (!keyPress(written))
    throw new Error(
      `There is no key “${written}”. Give one such as Enter, Escape, ArrowDown or Control+a.`
    )
  await doing.devtools
    .send("DOM.focus", { backendNodeId: control.node }, control.frame.session)
    .catch(() => {})
  await focused(doing, control)
  await key(doing.devtools, written)
}

/** Refuse to type unless it goes to `control`: not to whatever has focus. */
async function focused({ devtools }: Doing, { frame, node, ...it }: Control) {
  if (await devtools.onElement(frame, node, hasFocus).catch(() => false)) return
  throw new Error(`“${it.name || it.role}” doesn't take the keyboard. ${AGAIN}`)
}

async function key(devtools: DevTools, written: string) {
  const { text, ...pressed } = keyPress(written)!
  await devtools.send("Input.dispatchKeyEvent", {
    type: text ? "keyDown" : "rawKeyDown",
    ...pressed,
    ...(text ? { text } : {}),
  })
  await devtools.send("Input.dispatchKeyEvent", { type: "keyUp", ...pressed })
}

async function select(doing: Doing, control: Control, option: string) {
  await reach(doing, control)
  const done = await doing.devtools.onElement(
    control.frame,
    control.node,
    choose,
    option
  )
  if (done === "chosen") return
  throw new Error(
    done === "not a select"
      ? "That isn't a native select: click it, read the page, then click the option."
      : `It has no option “${option}”. It offers: ${done.join(", ")}.`
  )
}

async function scroll({ devtools }: Doing, site: string, direction: string) {
  const [page] = await devtools.frames()
  if (page?.site !== site)
    throw new Error(`The page has moved to another site. ${AGAIN}`)
  const { width, height } = await devtools.evaluate<{
    width: number
    height: number
  }>(page, "({ width: innerWidth, height: innerHeight })")
  const deltaY = Math.round(height * 0.8) * (direction === "up" ? -1 : 1)
  const at = { x: Math.round(width / 2), y: Math.round(height / 2) }
  await mouse(devtools, "mouseWheel", at, { deltaX: 0, deltaY })
}
