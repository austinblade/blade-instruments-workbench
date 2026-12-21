import type { BaseBranch } from "@workbench/host-api"
import { ArrowRightIcon } from "lucide-react"
import { useState, type FormEvent, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/**
 * Editable `→ base` chip showing the repository's resolved Base Branch.
 * Dashed border when guessed (or unresolved), solid when remembered.
 */
export function BaseBranchChip({
  base,
  busy,
  onSave,
}: {
  base: BaseBranch | null
  busy: boolean
  onSave: (branch: string | null) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")

  const start = () => {
    setDraft(base?.branch ?? "")
    setEditing(true)
  }

  const commit = async () => {
    setEditing(false)
    const trimmed = draft.trim()
    await onSave(trimmed || null)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void commit()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault()
      setEditing(false)
    }
  }

  if (editing) {
    return (
      <form onSubmit={onSubmit} className="inline-flex items-center gap-1">
        <Input
          aria-label="Base Branch"
          value={draft}
          disabled={busy}
          placeholder="main"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => void commit()}
          className="h-7 w-32 px-2 font-mono text-small"
        />
      </form>
    )
  }

  const label = base?.branch ?? "set base"
  const guessed = !base || base.source !== "remembered"
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-base-branch={base?.branch ?? ""}
      disabled={busy}
      aria-label={`Base Branch: ${label}`}
      title="Click to change Base Branch"
      onClick={start}
      className={cn(
        "h-7 gap-1 px-2 font-mono text-small",
        guessed && "border-dashed text-muted-foreground"
      )}
    >
      <ArrowRightIcon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{label}</span>
    </Button>
  )
}
