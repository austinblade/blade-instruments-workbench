import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { FakeArtboard } from "./fake-design-records"
import { world, type World } from "./world"

/*
 * The Design Board as a Scenario sees it (design-board.feature): its
 * frames, its toolbar and cards, and the fake Host's Designs behind it.
 * An Artboard's page runs in a sandboxed frame on another origin, so the
 * test reaches into it only through Playwright (`frameLocator`), and a
 * page reports what it heard by posting a probe to its parent.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 5000 })

/** What a Scenario remembers between its steps. */
type Memo = {
  /** Where an Artboard was before I dragged it, and where it went. */
  was?: { x: number; y: number }
  moved?: { x: number; y: number }
  /** The frames before a change, to tell which reloaded. */
  frames?: Map<string, HTMLIFrameElement>
  /** What pages posted to their parent. */
  probes: Record<string, unknown>[]
}
const memos = new WeakMap<World, Memo>()
export function memo(): Memo {
  const w = world()
  let kept = memos.get(w)
  if (!kept) {
    const probes: Record<string, unknown>[] = []
    window.addEventListener("message", (event) => {
      const data = event.data as Record<string, unknown> | null
      if (data && typeof data === "object" && "probe" in data) probes.push(data)
    })
    kept = { probes }
    memos.set(w, kept)
  }
  return kept
}

export const designs = () => world().host.extensions.designs
export const current = () =>
  designs().record(designs().currentOf(world().sessionId!))
export const artboard = (name: string) => {
  const found = current().artboards.find((a) => a.name === name)
  if (!found) throw new Error(`The Design has no Artboard ${name}`)
  return found
}

export const board = () =>
  document.querySelector<HTMLElement>("[data-design-board]")
export const frame = (name: string) =>
  document.querySelector<HTMLIFrameElement>(
    `[data-artboard="${CSS.escape(name)}"] iframe[data-design-frame]`
  )
export const label = (name: string) =>
  document.querySelector<HTMLElement>(
    `[data-artboard="${CSS.escape(name)}"] [data-artboard-label]`
  )

/** Inside an Artboard's page, through Playwright. */
export const inPage = (name: string) =>
  page.frameLocator(page.elementLocator(frame(name)!))

/** The board is open on the Canvas's Design Tab, with these Artboards drawn and loaded. */
export async function showing(names: string[]) {
  for (const name of names)
    await poll(() => frame(name)?.dataset.ready).toBe("true")
}

/** A Session in `path` whose Agent has created `artboards`, opening the board. */
export async function boardWith(
  artboards: Partial<FakeArtboard>[],
  path = "~/dev/tally"
) {
  const w = world()
  memo()
  w.host.extensions.setEnabled(path, "design-board", true)
  w.sessionId = w.host.openSession(path)
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
  designs().agentCreate(w.sessionId, artboards)
  await showing(artboards.map((a) => a.name!))
}

export const click = (el: Element) => userEvent.click(page.elementLocator(el))
export const button = (name: string) =>
  page.getByRole("button", { name, exact: true })
export const inBoard = (name: string) =>
  page.getByRole("button", { name, exact: true })

export async function chooseTool(
  name: "Select" | "Hand" | "Comment" | "Edit text"
) {
  await page
    .getByRole("group", { name: "Tool" })
    .getByRole("button", { name })
    .click()
  await poll(() => board()?.dataset.tool).toBe(
    { Select: "select", Hand: "hand", Comment: "comment", "Edit text": "edit" }[
      name
    ]
  )
}

/** Select an Artboard by its label, as a click on it does. */
export async function select(name: string) {
  await chooseTool("Select")
  await click(label(name)!.querySelector("span")!)
  await poll(() =>
    frame(name)?.closest("[data-selected]")?.getAttribute("data-selected")
  ).toBe("true")
}

/** Drag an Artboard by its label, `dx` and `dy` screen pixels, as the mouse does. */
export function drag(name: string, dx: number, dy: number) {
  const handle = label(name)!.querySelector("span")!
  const box = handle.getBoundingClientRect()
  const at = (x: number, y: number) => ({
    bubbles: true,
    cancelable: true,
    view: window,
    button: 0,
    buttons: 1,
    clientX: box.left + 4 + x,
    clientY: box.top + 4 + y,
  })
  handle.dispatchEvent(new MouseEvent("mousedown", at(0, 0)))
  for (let i = 1; i <= 5; i++)
    window.dispatchEvent(
      new MouseEvent("mousemove", at((dx * i) / 5, (dy * i) / 5))
    )
  window.dispatchEvent(new MouseEvent("mouseup", at(dx, dy)))
}

/** What the fake Agent was sent as the person's Prompts in this Session. */
export const prompts = () =>
  world()
    .host.agent.prompts.filter((p) => p.sessionId === world().sessionId)
    .map((p) => p.text)

/** Pin a Design Comment on `target` in an Artboard's page. */
export async function pin(
  on: string,
  target: string,
  text: string,
  send: boolean
) {
  await chooseTool("Comment")
  await poll(() => frame(on)!.style.pointerEvents).toBe("auto")
  await inPage(on).getByText(target, { exact: true }).click()
  const card = page.getByRole("dialog", { name: /^Comment on / })
  await expect.element(card).toBeVisible()
  if (!send) await card.getByRole("checkbox", { name: "Send to agent" }).click()
  await card.getByRole("textbox", { name: "Design Comment" }).fill(text)
  await card.getByRole("button", { name: "Comment", exact: true }).click()
}

/** Edit an element's text in place with the Edit text tool. */
export async function editText(on: string, text: string) {
  await chooseTool("Edit text")
  await poll(() => frame(on)!.style.pointerEvents).toBe("auto")
  const heading = inPage(on).getByRole("heading")
  await heading.dblClick()
  await heading.fill(text)
  await userEvent.keyboard("{Enter}")
}

/** A page that tells its parent what its Tweaks reached it as. */
export const probingPage = (key: string) =>
  `<!doctype html><html><head></head><body><h1>Tweaked</h1><script>
addEventListener("tweaks", function (e) {
  parent.postMessage({ probe: "tweaks", css: getComputedStyle(document.documentElement).getPropertyValue("--tweak-${key}").trim(), detail: e.detail }, "*");
});
</script></body></html>`
