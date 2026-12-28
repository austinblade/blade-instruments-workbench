import { useEffect, useState, type RefObject } from "react"

/** What is drawn over the Workbench: its dialogs, and whatever floats. */
const LAYERS =
  '[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]'

/** Whether a layer is drawn where the Page is, rather than around it. */
function covers(layer: Element, place: Element) {
  if (layer.contains(place) || layer.getAttribute("data-state") === "closed")
    return false
  const a = layer.getBoundingClientRect()
  const b = place.getBoundingClientRect()
  return (
    a.width > 0 &&
    a.left < b.right &&
    b.left < a.right &&
    a.top < b.bottom &&
    b.top < a.bottom
  )
}

/**
 * Whether a menu, dialog or popover is over the Page's place. Desktop draws
 * a Page above the whole Workbench (adr/0015), so it leaves the screen for
 * them. Layers are portalled into `<body>`, so a change there is when to look;
 * they settle into place a frame later.
 */
export function useCovered(place: RefObject<Element | null>) {
  const [covered, setCovered] = useState(false)
  useEffect(() => {
    let frame = 0
    const look = () => {
      const at = place.current
      setCovered(
        !!at &&
          [...document.querySelectorAll(LAYERS)].some((l) => covers(l, at))
      )
    }
    const changed = () => {
      look()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(look)
    }
    changed()
    const watch = new MutationObserver(changed)
    watch.observe(document.body, { childList: true })
    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [place])
  return covered
}
