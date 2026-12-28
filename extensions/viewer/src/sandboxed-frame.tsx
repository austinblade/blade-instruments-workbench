import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Document } from "./autosave.ts"
import { buildSandboxedHtml, type FrameTheme } from "./frame.ts"

const THEME_VARS = [
  "--paper",
  "--paper-well",
  "--ink",
  "--graphite",
  "--faint",
  "--rule",
  "--vermilion",
  "--celadon",
  "--straw",
  "--background",
  "--foreground",
  "--card",
  "--card-foreground",
  "--muted",
  "--muted-foreground",
  "--border",
  "--primary",
  "--primary-foreground",
  "--destructive",
] as const

/**
 * The faces as the page resolves them. The font tokens are inlined into
 * their utilities, so no `--font-*` variable exists to copy.
 */
function readFonts(): Record<string, string> {
  const probe = document.createElement("span")
  probe.className = "font-mono"
  probe.hidden = true
  document.body.append(probe)
  const mono = getComputedStyle(probe).fontFamily
  probe.remove()
  return {
    "--font-sans": getComputedStyle(document.body).fontFamily,
    "--font-mono": mono,
  }
}

function readFrameTheme(): FrameTheme {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const vars: Record<string, string> = {}
  for (const [name, val] of [
    ...THEME_VARS.map((name) => [name, style.getPropertyValue(name)] as const),
    ...Object.entries(readFonts()),
  ]) {
    if (val.trim()) vars[name] = val.trim()
  }
  return { dark: root.classList.contains("dark"), vars }
}

/** An HTML document's Preview, following the Workbench's theme. */
export function SandboxedFrame({ doc }: { readonly doc: Document }) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [initialTheme] = useState<FrameTheme>(() => readFrameTheme())
  const srcDoc = useMemo(
    () => buildSandboxedHtml(doc.content, initialTheme),
    [doc.content, initialTheme]
  )

  const sync = useCallback(() => {
    const theme = readFrameTheme()
    frameRef.current?.contentWindow?.postMessage(
      { type: "workbench:theme", dark: theme.dark, vars: theme.vars },
      "*"
    )
  }, [])
  useEffect(() => {
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }, [sync])

  return (
    <iframe
      ref={frameRef}
      title={doc.title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      onLoad={sync}
      srcDoc={srcDoc}
      data-viewer-frame={doc.path}
      className="h-full w-full border-0 bg-paper"
    />
  )
}
