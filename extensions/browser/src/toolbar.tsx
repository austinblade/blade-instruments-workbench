import type { BrowserPageState } from "@workbench/extension-api"
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  SquareDashedMousePointer,
} from "lucide-react"
import { useState, type ReactNode } from "react"

import { toAddress } from "./address.ts"

function IconButton({
  label,
  title = label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  readonly label: string
  readonly title?: string
  readonly onClick: () => void
  readonly disabled: boolean
  readonly pressed?: boolean
  readonly children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-7 shrink-0 items-center justify-center text-graphite hover:bg-paper-well hover:text-ink disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent aria-pressed:bg-ink aria-pressed:text-paper [&_svg]:size-4"
    >
      {children}
    </button>
  )
}

/** The Browser's toolbar: back, forward, reload, the address and Pick. */
export function Toolbar({
  state,
  picking,
  onOpen,
  onGo,
  onPick,
}: {
  readonly state: BrowserPageState | undefined
  readonly picking: boolean
  readonly onOpen: (url: string) => void
  readonly onGo: (to: "back" | "forward" | "reload") => void
  readonly onPick: () => void
}) {
  const url = state?.url ?? ""
  // The field is mine while I type, and the Page's whenever it moves.
  const [draft, setDraft] = useState(url)
  const [shown, setShown] = useState(url)
  const [invalid, setInvalid] = useState(false)
  if (shown !== url) {
    setShown(url)
    setDraft(url)
    setInvalid(false)
  }
  return (
    <div
      role="toolbar"
      aria-label="Browser"
      className="flex shrink-0 items-center gap-1 border-b border-rule bg-paper px-2 py-1"
    >
      <IconButton
        label="Back"
        disabled={!state?.canGoBack}
        onClick={() => onGo("back")}
      >
        <ArrowLeft aria-hidden />
      </IconButton>
      <IconButton
        label="Forward"
        disabled={!state?.canGoForward}
        onClick={() => onGo("forward")}
      >
        <ArrowRight aria-hidden />
      </IconButton>
      <IconButton
        label="Reload"
        disabled={!state}
        onClick={() => onGo("reload")}
      >
        <RotateCw aria-hidden />
      </IconButton>
      <form
        className="min-w-0 flex-1"
        onSubmit={(event) => {
          event.preventDefault()
          const next = toAddress(draft)
          setInvalid(!next)
          if (next) onOpen(next)
        }}
      >
        <input
          aria-label="Address"
          aria-invalid={invalid || undefined}
          title={invalid ? "Only http(s) addresses open here." : undefined}
          placeholder="Address"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          value={draft}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setDraft(event.target.value)}
          className="h-7 w-full border border-graphite bg-paper px-2 text-small text-ink outline-offset-2 placeholder:text-faint hover:border-ink focus-visible:outline focus-visible:outline-ring aria-invalid:border-vermilion"
        />
      </form>
      <IconButton
        label="Pick an element"
        title="Pick an element for the Composer (⌘⇧C)"
        pressed={picking}
        disabled={!state || !!state.error}
        onClick={onPick}
      >
        <SquareDashedMousePointer aria-hidden />
      </IconButton>
    </div>
  )
}
