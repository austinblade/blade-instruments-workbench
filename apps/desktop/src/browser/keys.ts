/*
 * Keys as the DevTools protocol sends them, from how a person writes them:
 * "Enter", "Shift+Tab", "Control+a".
 */

const NAMED: Record<string, { code: string; vk: number; text?: string }> = {
  Enter: { code: "Enter", vk: 13, text: "\r" },
  Tab: { code: "Tab", vk: 9 },
  Escape: { code: "Escape", vk: 27 },
  Backspace: { code: "Backspace", vk: 8 },
  Delete: { code: "Delete", vk: 46 },
  ArrowLeft: { code: "ArrowLeft", vk: 37 },
  ArrowUp: { code: "ArrowUp", vk: 38 },
  ArrowRight: { code: "ArrowRight", vk: 39 },
  ArrowDown: { code: "ArrowDown", vk: 40 },
  Home: { code: "Home", vk: 36 },
  End: { code: "End", vk: 35 },
  PageUp: { code: "PageUp", vk: 33 },
  PageDown: { code: "PageDown", vk: 34 },
}
const ALIASES: Record<string, string> = {
  Esc: "Escape",
  Return: "Enter",
  Space: " ",
  Ctrl: "Control",
  Cmd: "Meta",
  Command: "Meta",
  Option: "Alt",
}
const MODIFIERS: Record<string, number> = {
  Alt: 1,
  Control: 2,
  Meta: 4,
  Shift: 8,
}
/** What macOS does for a shortcut, which a synthesized key doesn't. */
const COMMANDS: Record<string, string> = { a: "selectAll" }

export type KeyPress = {
  key: string
  code: string
  windowsVirtualKeyCode: number
  modifiers: number
  text?: string
  commands?: string[]
}

/** The key press `written` names, or undefined if it names none. */
export function keyPress(written: string): KeyPress | undefined {
  // "+" itself, and "Control++", end in the key.
  const parts = written.split(/\+(?=.)/).map((part) => ALIASES[part] ?? part)
  const key = parts.pop()!
  let modifiers = 0
  for (const part of parts) {
    const bit = MODIFIERS[part]
    if (!bit) return undefined
    modifiers |= bit
  }
  const named = NAMED[key]
  if (named) {
    const { code, vk, text } = named
    return {
      key,
      code,
      windowsVirtualKeyCode: vk,
      modifiers,
      ...(text ? { text } : {}),
    }
  }
  if ([...key].length !== 1) return undefined
  const upper = key.toUpperCase()
  const command = modifiers & (2 | 4) ? COMMANDS[key.toLowerCase()] : undefined
  const code = /[A-Z]/.test(upper)
    ? `Key${upper}`
    : /\d/.test(key)
      ? `Digit${key}`
      : key === " "
        ? "Space"
        : ""
  return {
    key,
    code,
    windowsVirtualKeyCode: /[A-Z0-9 ]/.test(upper) ? upper.charCodeAt(0) : 0,
    modifiers,
    ...(modifiers & ~8 ? {} : { text: key }),
    ...(command ? { commands: [command] } : {}),
  }
}
