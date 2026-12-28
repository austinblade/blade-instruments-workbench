/*
 * What runs on a Page's elements (devtools.ts, onElement): each function
 * goes to the Page as its source, so it stands alone, with nothing of this
 * module's in it. `this` is the element.
 */

export type Spot =
  { at: { x: number; y: number } } | { not: "gone" | "hidden" | "covered" }

/** Bring the element into view, at once. */
export function intoView(this: Element) {
  this.scrollIntoView({
    block: "center",
    inline: "center",
    behavior: "instant",
  })
}

/** A point of the element's that a click there would reach. */
export function spot(this: Element): Spot {
  if (!this.isConnected) return { not: "gone" }
  const boxes = [...this.getClientRects()].flatMap((box) => {
    const left = Math.max(0, box.left)
    const top = Math.max(0, box.top)
    const right = Math.min(innerWidth, box.right)
    const bottom = Math.min(innerHeight, box.bottom)
    return right - left >= 1 && bottom - top >= 1
      ? [{ x: (left + right) / 2, y: (top + bottom) / 2 }]
      : []
  })
  if (!boxes.length) return { not: "hidden" }
  const root = this.getRootNode() as Document | ShadowRoot
  const reaches = ({ x, y }: { x: number; y: number }) => {
    const hit = root.elementFromPoint(x, y)
    if (!hit) return false
    if (this.contains(hit)) return true
    // A styled checkbox is clicked through its label.
    const label = hit.closest("label")
    return label !== null && label.control === this
  }
  const at = boxes.find(reaches)
  return at ? { at } : { not: "covered" }
}

/** Where a frame's document starts, if the point `x`, `y` in it is reached. */
export function frameSpot(this: Element, x: number, y: number): Spot {
  if (!this.isConnected) return { not: "gone" }
  const box = this.getBoundingClientRect()
  const style = getComputedStyle(this)
  const at = {
    x: box.left + this.clientLeft + parseFloat(style.paddingLeft) + x,
    y: box.top + this.clientTop + parseFloat(style.paddingTop) + y,
  }
  const root = this.getRootNode() as Document | ShadowRoot
  return root.elementFromPoint(at.x, at.y) === this
    ? { at }
    : { not: "covered" }
}

/** Whether text can be typed into the element. */
export function takesText(this: Element) {
  if (this instanceof HTMLTextAreaElement) return !this.readOnly
  if (this instanceof HTMLInputElement)
    return (
      !this.readOnly &&
      !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/.test(
        this.type
      )
    )
  return this instanceof HTMLElement && this.isContentEditable
}

/** Whether what is typed goes to the element. */
export function hasFocus(this: Element) {
  const { activeElement } = this.getRootNode() as Document | ShadowRoot
  return activeElement !== null && this.contains(activeElement)
}

/** Choose a native select's option that reads `wanted`; or what it offers. */
export function choose(
  this: Element,
  wanted: string
): "chosen" | "not a select" | string[] {
  if (!(this instanceof HTMLSelectElement)) return "not a select"
  const options = [...this.options].filter((option) => !option.disabled)
  const reads = (option: HTMLOptionElement) => option.label.trim()
  const option =
    options.find((o) => reads(o) === wanted.trim()) ??
    options.find((o) => o.value === wanted)
  if (!option) return options.slice(0, 50).map(reads)
  option.selected = true
  this.dispatchEvent(new Event("input", { bubbles: true }))
  this.dispatchEvent(new Event("change", { bubbles: true }))
  return "chosen"
}
