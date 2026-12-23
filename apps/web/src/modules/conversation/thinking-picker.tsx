import type { ThinkingLevel } from "@workbench/host-api"
import { BrainIcon, ChevronDownIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/** The thinking picker: the Thinking Levels the Session's Model supports. */
export function ThinkingPicker({
  level,
  levels,
  choose,
  compact = false,
}: {
  level: ThinkingLevel
  levels: readonly ThinkingLevel[]
  choose: (level: ThinkingLevel) => void
  compact?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-thinking-picker={level}
          title={`Thinking: ${level}`}
          aria-label={`Thinking: ${level}`}
          className={
            compact
              ? "gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
              : undefined
          }
        >
          <BrainIcon
            aria-hidden="true"
            className={compact ? "size-3 text-graphite" : "text-graphite"}
          />
          {level}
          <ChevronDownIcon
            aria-hidden="true"
            className={compact ? "size-3 text-graphite" : "text-graphite"}
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent data-thinking-menu>
        <DropdownMenuLabel>Thinking</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={level}
          onValueChange={(chosen) => choose(chosen as ThinkingLevel)}
        >
          {levels.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              data-thinking-level={option}
            >
              {option}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
