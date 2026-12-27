/*
 * Present: one Artboard filling the window, live and clickable at its own
 * viewport, scaled down to fit and never up. ←/→ step through the
 * Artboards in board order and Escape leaves.
 */

import { ChevronLeft, ChevronRight, X } from "lucide-react"
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

import type { Artboard } from "./design.ts"
import { Frame } from "./frame.tsx"
import { frameTweaks } from "./prompts.ts"
import { IconButton } from "./ui.tsx"

/** Room left around the page for the bar above it. */
const CHROME = { x: 48, y: 96 }

function useWindowSize() {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  useEffect(() => {
    const resize = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener("resize", resize)
    return () => window.removeEventListener("resize", resize)
  }, [])
  return size
}

export function Presenter({
  artboards,
  start,
  onClose,
}: {
  readonly artboards: readonly Artboard[]
  readonly start: string
  readonly onClose: () => void
}) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      artboards.findIndex((a) => a.id === start)
    )
  )
  const size = useWindowSize()
  const last = artboards.length - 1
  const artboard = artboards[Math.min(index, last)]

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, last))
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0))
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [last, onClose])

  if (!artboard) return null
  const scale = Math.min(
    1,
    (size.width - CHROME.x) / artboard.width,
    (size.height - CHROME.y) / artboard.height
  )
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col items-center gap-4 bg-paper p-4 text-ink"
      role="dialog"
      aria-label={`Presenting ${artboard.name}`}
      data-presenting={artboard.name}
    >
      <header className="flex w-full items-center gap-2">
        <IconButton
          label="Previous Artboard"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          <ChevronLeft />
        </IconButton>
        <span className="text-small">
          {artboard.name}{" "}
          <span className="text-graphite">
            · {index + 1} of {artboards.length}
          </span>
        </span>
        <IconButton
          label="Next Artboard"
          disabled={index === last}
          onClick={() => setIndex(index + 1)}
        >
          <ChevronRight />
        </IconButton>
        <IconButton
          label="Stop presenting"
          title="Stop presenting (Esc)"
          className="ml-auto"
          onClick={onClose}
        >
          <X />
        </IconButton>
      </header>
      <div
        className="overflow-hidden border border-rule"
        style={{
          width: artboard.width * scale,
          height: artboard.height * scale,
        }}
      >
        <Frame
          key={artboard.id}
          artboard={artboard}
          tweaks={frameTweaks(artboard)}
          mode="interact"
          interactive
          className="origin-top-left border-0 bg-paper"
          style={{
            width: artboard.width,
            height: artboard.height,
            transform: `scale(${scale})`,
          }}
        />
      </div>
    </div>,
    document.body
  )
}
