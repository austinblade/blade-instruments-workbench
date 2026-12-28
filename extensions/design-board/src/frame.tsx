/*
 * One Artboard's page in a sandboxed frame, kept in step with the board
 * through the bridge (bridge.ts): told its mode, its Tweak values and its
 * pins once it has loaded and whenever they change, and listened to for
 * what the person did in it.
 *
 * The page reloads only when its html changes. A Tweak is a message, not
 * a reload, which is what lets a slider drag repaint live.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react"

import type { Artboard } from "./design.ts"
import {
  TAG,
  isFromFrame,
  srcdocOf,
  type FrameMode,
  type FromFrame,
  type Pin,
  type ToFrame,
} from "./bridge.ts"

export type FrameProps = {
  readonly artboard: Artboard
  /** The Tweak values and the CSS variables they set (prompts.ts). */
  readonly tweaks: {
    values: Record<string, unknown>
    vars: Record<string, string>
  }
  readonly mode: FrameMode
  readonly pins?: readonly Pin[]
  /** Whether the page takes the pointer: off while the board pans or drags. */
  readonly interactive: boolean
  readonly onMessage?: (message: FromFrame, frame: HTMLIFrameElement) => void
  readonly className?: string
  readonly style?: CSSProperties
}

/** Ready while the html the page last said it loaded is still the html drawn. */
function useReady(
  ref: React.RefObject<HTMLIFrameElement | null>,
  html: string,
  onMessage: FrameProps["onMessage"]
) {
  const [readyFor, setReadyFor] = useState<string>()
  const loading = useRef(html)
  const handler = useRef(onMessage)
  useEffect(() => {
    handler.current = onMessage
    loading.current = html
  })
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      const frame = ref.current
      if (!frame || event.source !== frame.contentWindow) return
      if (!isFromFrame(event.data)) return
      if (event.data.type === "ready") setReadyFor(loading.current)
      handler.current?.(event.data, frame)
    }
    window.addEventListener("message", hear)
    return () => window.removeEventListener("message", hear)
  }, [ref])
  return readyFor === html
}

export function Frame({
  artboard,
  tweaks,
  mode,
  pins,
  interactive,
  onMessage,
  className,
  style,
}: FrameProps) {
  const ref = useRef<HTMLIFrameElement>(null)
  const srcDoc = useMemo(() => srcdocOf(artboard.html), [artboard.html])
  const ready = useReady(ref, artboard.html, onMessage)

  const tell = (message: ToFrame) =>
    ref.current?.contentWindow?.postMessage({ ...message, [TAG]: true }, "*")
  useEffect(() => {
    if (ready) tell({ type: "mode", mode })
  }, [ready, mode])
  const tweaksKey = JSON.stringify(tweaks)
  useEffect(() => {
    if (ready) tell({ type: "tweaks", ...JSON.parse(tweaksKey) })
  }, [ready, tweaksKey])
  const pinsKey = JSON.stringify(pins ?? [])
  useEffect(() => {
    if (ready) tell({ type: "pins", pins: JSON.parse(pinsKey) })
  }, [ready, pinsKey])

  return (
    <iframe
      ref={ref}
      title={artboard.name}
      srcDoc={srcDoc}
      // Never allow-same-origin: the page is the Agent's, and on the
      // Workbench's origin it would hold the Host's connection.
      sandbox="allow-scripts allow-forms allow-modals allow-popups"
      referrerPolicy="no-referrer"
      className={className}
      style={{
        // What a browser tab draws behind a page that sets no background:
        // the light scheme's canvas, whatever the Workbench's theme.
        colorScheme: "light",
        background: "Canvas",
        ...style,
        pointerEvents: interactive ? "auto" : "none",
      }}
      data-design-frame={artboard.id}
      data-ready={ready ? "true" : "false"}
    />
  )
}
