import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react"

/**
 * What a control opens under itself. It takes the focus, and closes on
 * Escape or a press anywhere else.
 */
export function Popup({
  align,
  onClose,
  children,
}: {
  readonly align: "left" | "right"
  readonly onClose: () => void
  readonly children: ReactNode
}) {
  const popup = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    popup.current
      ?.querySelector<HTMLElement>("input, [aria-checked=true], button:enabled")
      ?.focus()
    const press = (event: PointerEvent) => {
      const { target } = event
      // Its own control closes it by itself.
      const own = popup.current?.parentElement
      if (!(target instanceof Node && own?.contains(target))) close.current()
    }
    document.addEventListener("pointerdown", press)
    return () => document.removeEventListener("pointerdown", press)
  }, [])

  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      return onClose()
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const items = [
      ...(popup.current?.querySelectorAll<HTMLElement>("button:enabled") ?? []),
    ]
    const at = items.findIndex((item) => item === document.activeElement)
    items.at((at + step) % items.length)?.focus()
  }
  return (
    <div
      ref={popup}
      onKeyDown={keys}
      className={`absolute top-full z-30 mt-1 border border-rule bg-paper text-ink ${align === "left" ? "left-0" : "right-0"}`}
    >
      {children}
    </div>
  )
}

export type Choice = {
  readonly label: string
  readonly icon?: ReactNode
  readonly chosen: boolean
  readonly disabled: boolean
  readonly choose: () => void
}

export function PopupMenu({
  label,
  choices,
}: {
  readonly label: string
  readonly choices: readonly Choice[]
}) {
  return (
    <div role="menu" aria-label={label} className="flex w-40 flex-col py-1">
      {choices.map((choice) => (
        <button
          key={choice.label}
          type="button"
          role="menuitemradio"
          aria-checked={choice.chosen}
          disabled={choice.disabled}
          onClick={choice.choose}
          className="flex h-7 items-center gap-2 px-3 text-left text-xs text-ink hover:bg-paper-well focus-visible:bg-paper-well focus-visible:outline-none disabled:text-faint disabled:hover:bg-transparent aria-checked:bg-paper-well aria-checked:font-medium [&_svg]:size-4"
        >
          {choice.icon}
          {choice.label}
        </button>
      ))}
    </div>
  )
}
