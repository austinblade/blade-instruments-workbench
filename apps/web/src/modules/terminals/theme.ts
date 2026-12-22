import type { ITheme } from "@xterm/xterm"

function readToken(name: string, alpha = 1): string | undefined {
  if (typeof document === "undefined") return undefined
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
  if (!value) return undefined
  const canvas = document.createElement("canvas")
  canvas.width = 1
  canvas.height = 1
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return undefined
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return alpha === 1
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Build an xterm.js color theme from Blade Instruments CSS tokens. */
export function terminalTheme(): ITheme {
  const bg = readToken("--paper-well") ?? "#1B1C19"
  const fg = readToken("--ink") ?? "#ECE7D9"
  const muted = readToken("--graphite") ?? "#9A9A90"
  const red = readToken("--vermilion") ?? "#E06A5C"
  const green = readToken("--celadon") ?? "#9CC2B6"
  const yellow = readToken("--straw") ?? "#C9A85A"
  const blue = readToken("--indigo") ?? "#9AAAD0"
  const magenta = readToken("--rose") ?? "#D8AEB3"
  const selection = readToken("--graphite", 0.3)

  return {
    background: bg,
    foreground: fg,
    cursor: fg,
    cursorAccent: bg,
    selectionBackground: selection,
    black: bg,
    brightBlack: muted,
    red,
    brightRed: red,
    green,
    brightGreen: green,
    yellow,
    brightYellow: yellow,
    blue,
    brightBlue: blue,
    magenta,
    brightMagenta: magenta,
    cyan: green,
    brightCyan: green,
    white: fg,
    brightWhite: fg,
  }
}

export function isTerminalShortcut(event: KeyboardEvent): boolean {
  return (
    event.altKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    event.code === "Backquote"
  )
}
