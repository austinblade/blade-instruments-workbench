import type { ExtensionBrowserPage } from "@workbench/extension-api"
import { useEffect, useRef, useState } from "react"

import { useCovered } from "./covered.ts"

/**
 * Where the Page goes: Desktop draws it over this element, for as long as a
 * person can see the element and nothing is over it.
 */
export function Place({ page }: { readonly page: ExtensionBrowserPage }) {
  const place = useRef<HTMLDivElement>(null)
  const covered = useCovered(place)
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) =>
      setSeen(entry?.isIntersecting ?? false)
    )
    watch.observe(place.current!)
    return () => watch.disconnect()
  }, [])

  const shown = seen && !covered
  useEffect(() => {
    const at = place.current
    if (!shown || !at) return
    let sent = ""
    let frame = 0
    // Every frame: a Canvas dragged, maximized or sliding in moves it, and
    // no one event says so. Only a change is sent.
    const follow = () => {
      const { x, y, width, height } = at.getBoundingClientRect()
      const now = [x, y, width, height].join()
      if (now !== sent) page.show({ x, y, width, height })
      sent = now
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => {
      cancelAnimationFrame(frame)
      page.hide()
    }
  }, [page, shown])

  return <div ref={place} data-page-place className="h-full w-full" />
}
