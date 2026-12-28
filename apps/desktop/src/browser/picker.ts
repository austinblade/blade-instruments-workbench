import type { PickedOnPage } from "@workbench/desktop-bridge"
import type { WebContents } from "electron"

/*
 * Picking an element on a Page, ported from driver's picker. `pickElement`
 * runs in the Page, as its source, so it stands alone.
 */

const HTML_LIMIT = 4096

type Found = Omit<PickedOnPage, "url" | "picture"> & {
  rect: { x: number; y: number; width: number; height: number }
}

function pickElement(limit: number): Promise<Found | null> {
  const KEY = "__workbenchPick"
  const page = window as unknown as Record<string, (() => void) | undefined>
  const STYLES =
    "display position box-sizing width height margin padding color background-color font-family font-size font-weight line-height border border-radius gap flex-direction align-items justify-content".split(
      " "
    )
  const PLAIN = new Set([
    "",
    "none",
    "normal",
    "auto",
    "0px",
    "rgba(0, 0, 0, 0)",
    "0px none rgb(0, 0, 0)",
  ])

  /** One step of an element's path: its tag, a class or two, its position. */
  const step = (element: Element) => {
    const classes = [...element.classList]
      .filter((name) => /^[a-z_-][\w-]*$/i.test(name))
      .slice(0, 2)
    const tag = element.localName
    const same = [...(element.parentElement?.children ?? [])].filter(
      (other) => other.localName === tag
    )
    const at =
      same.length > 1 ? `:nth-of-type(${same.indexOf(element) + 1})` : ""
    return tag + classes.map((name) => `.${name}`).join("") + at
  }
  const selectorOf = (element: Element) => {
    const parts: string[] = []
    for (let at: Element | null = element; at; at = at.parentElement) {
      const id = at.id && `#${CSS.escape(at.id)}`
      const ends = id && document.querySelectorAll(id).length === 1
      if (ends) return [id, ...parts].join(" > ")
      if (at === document.body) return ["body", ...parts].join(" > ")
      parts.unshift(step(at))
    }
    return parts.join(" > ")
  }
  const describe = (element: Element): Found => {
    const computed = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    const x = Math.max(0, box.left)
    const y = Math.max(0, box.top)
    const html = element.outerHTML
    return {
      selector: selectorOf(element),
      html: html.slice(0, limit),
      truncated: html.length > limit,
      styles: Object.fromEntries(
        STYLES.map((name) => [name, computed.getPropertyValue(name)]).filter(
          ([, value]) => !PLAIN.has(value!)
        )
      ),
      size: { width: Math.round(box.width), height: Math.round(box.height) },
      rect: {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(0, Math.round(Math.min(box.right, innerWidth) - x)),
        height: Math.max(0, Math.round(Math.min(box.bottom, innerHeight) - y)),
      },
    }
  }

  page[KEY]?.()
  return new Promise((resolve) => {
    const outline = document.createElement("div")
    outline.style.cssText =
      "all:initial;position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:2px solid #4f6286;background:rgba(79,98,134,.12);display:none"
    const listening = new AbortController()
    const finish = (found: Found | null) => {
      listening.abort()
      outline.remove()
      delete page[KEY]
      resolve(found)
    }
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const on = (types: string, hear: (event: Event) => void) => {
      for (const type of types.split(" "))
        window.addEventListener(type, hear, {
          capture: true,
          signal: listening.signal,
        })
    }
    on("mousemove", ({ target }) => {
      if (!(target instanceof Element)) return
      const { left, top, width, height } = target.getBoundingClientRect()
      Object.assign(outline.style, {
        display: "block",
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      })
    })
    on("pointerdown mousedown pointerup mouseup", swallow)
    on("click", (event) => {
      swallow(event)
      finish(event.target instanceof Element ? describe(event.target) : null)
    })
    on("keydown", (event) => {
      if ((event as KeyboardEvent).key !== "Escape") return
      swallow(event)
      finish(null)
    })
    page[KEY] = () => finish(null)
    document.documentElement.append(outline)
  })
}

/**
 * Have the person pick an element on a Page, with a picture of what shows
 * of it. Undefined if they press Escape, pick again, or the Page goes.
 */
export async function pickOn(
  contents: WebContents
): Promise<PickedOnPage | undefined> {
  contents.focus()
  const gone = new Promise<null>((resolve) =>
    contents.once("did-start-navigation", () => resolve(null))
  )
  const picking = contents.executeJavaScript(
    `(${pickElement.toString()})(${HTML_LIMIT})`,
    true
  ) as Promise<Found | null>
  const found = await Promise.race([picking.catch(() => null), gone])
  if (!found) return undefined
  const { rect, ...element } = found
  const url = contents.getURL()
  if (!rect.width || !rect.height) return { ...element, url }
  const image = await contents.capturePage(rect).catch(() => undefined)
  if (!image || image.isEmpty()) return { ...element, url }
  return { ...element, url, picture: image.toPNG().toString("base64") }
}
