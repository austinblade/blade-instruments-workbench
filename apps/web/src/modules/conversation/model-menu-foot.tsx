import type { ThinkingLevel } from "@workbench/host-api"
import type { KeyboardEvent } from "react"

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"

/** The Thinking Levels the current Model supports, and the one it runs at. */
export type Thinking = {
  level: ThinkingLevel
  levels: readonly ThinkingLevel[]
  choose: (level: ThinkingLevel) => void
}

/**
 * The Thinking Levels, side by side in the model menu. Choosing one leaves
 * the menu open: it is a setting of the Model above it, not a destination.
 */
function ThinkingLevels({ level, levels, choose }: Thinking) {
  // The row reads left to right, so ← and → move along it too.
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    event.stopPropagation()
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[role^=menuitem]"),
    ]
    const at = items.indexOf(document.activeElement as HTMLElement)
    items[Math.min(Math.max(at + by, 0), items.length - 1)]?.focus()
  }
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>Thinking</DropdownMenuLabel>
      <div className="mx-2 mb-1 flex border border-rule" onKeyDown={step}>
        {levels.map((option) => (
          <DropdownMenuItem
            key={option}
            role="menuitemradio"
            aria-checked={option === level}
            data-thinking-level={option}
            className="flex-1 justify-center border-rule px-1 text-xs not-first:border-l aria-checked:bg-foreground aria-checked:text-background aria-checked:focus:bg-foreground aria-checked:focus:opacity-85"
            onSelect={(event) => {
              event.preventDefault()
              choose(option)
            }}
          >
            {option}
          </DropdownMenuItem>
        ))}
      </div>
    </DropdownMenuGroup>
  )
}

/** Whether the Model has a Thinking Level to choose: more than one. */
export function choosable(
  thinking: Thinking | undefined
): thinking is Thinking {
  return !!thinking && thinking.levels.length > 1
}

/** Under the Models: the Thinking Level, then Save as default. */
export function MenuFoot({
  thinking,
  saved,
  save,
}: {
  thinking: Thinking | undefined
  saved: boolean
  save: () => void
}) {
  return (
    <>
      {choosable(thinking) && (
        <>
          <DropdownMenuSeparator />
          <ThinkingLevels {...thinking} />
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-save-default={saved ? "saved" : ""}
        onSelect={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <span className="flex flex-col">
          <span>Save as default</span>
          <span className="text-muted-foreground">
            {saved ? "Saved" : "For new Sessions"}
          </span>
        </span>
      </DropdownMenuItem>
    </>
  )
}
