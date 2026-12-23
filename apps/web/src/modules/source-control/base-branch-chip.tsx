import type { BaseBranch } from "@workbench/host-api"
import { ArrowRightIcon } from "lucide-react"
import { useEffect, useRef, useState, type FormEvent } from "react"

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
  const chip = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const returnFocus = useRef(false)

  // Closing the editor gives focus back to the chip that opened it, once
  // the save it started has finished and the chip is enabled again.
  useEffect(() => {
    if (editing || busy || !returnFocus.current) return
    returnFocus.current = false
    chip.current?.focus()
  }, [editing, busy])

  const start = () => {
    setDraft(base?.branch ?? "")
    setEditing(true)
  }

  const close = (refocus: boolean) => {
    returnFocus.current = refocus
    setEditing(false)
  }

  const commit = async (refocus = false) => {
    close(refocus)
    const trimmed = draft.trim()
    await onSave(trimmed || null)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void commit(true)
  }

  // Escape cancels the edit and nothing else. A Sheet around the Canvas
  // listens for Escape on the document in the capture phase, so the field
  // claims it on the window, the one place that hears it first.
  useEffect(() => {
    if (!editing) return
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.target !== field.current) return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    window.addEventListener("keydown", onEscape, { capture: true })
    return () =>
      window.removeEventListener("keydown", onEscape, { capture: true })
  }, [editing])

  if (editing) {
    return (
      <form onSubmit={onSubmit} className="inline-flex items-center gap-1">
        <Input
          ref={field}
          aria-label="Base Branch"
          autoFocus
          value={draft}
          disabled={busy}
          placeholder="main"
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={() => void commit()}
          className="h-7 w-32 px-2 font-mono text-small"
        />
      </form>
    )
  }

  const label = base?.branch ?? "Set base"
  const guessed = !base || base.source !== "remembered"
  const name = `Base Branch: ${label}${guessed ? ", guessed" : ""}`
  return (
    <Button
      ref={chip}
      type="button"
      variant="outline"
      size="sm"
      data-base-branch={base?.branch ?? ""}
      disabled={busy}
      aria-label={name}
      title={`Change Base Branch${guessed ? " (guessed)" : ""}`}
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
