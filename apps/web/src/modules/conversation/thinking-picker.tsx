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
}: {
  level: ThinkingLevel
  levels: readonly ThinkingLevel[]
  choose: (level: ThinkingLevel) => void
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
        >
          <BrainIcon aria-hidden="true" className="text-graphite" />
          {level}
          <ChevronDownIcon aria-hidden="true" className="text-graphite" />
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
