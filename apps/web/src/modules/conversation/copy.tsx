import { CheckIcon, CopyIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"

/** How long Copy says "Copied" before it is Copy again. */
const SAID_FOR = 1500

/** What Copy reads for a moment after it is pressed, by how it went. */
const SAID = { copied: "Copied", failed: "Couldn't copy" } as const

/**
 * A Copy button for `text`: it puts it on the clipboard, and reads
 * "Copied" for a moment, or "Couldn't copy" if the clipboard refused.
 * `label` names what it copies, for a screen reader.
 */
export function CopyButton({
  text,
  label,
  iconOnly = false,
}: {
  text: string
  label: string
  iconOnly?: boolean
}) {
  const [said, setSaid] = useState<keyof typeof SAID>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    const result = await navigator.clipboard.writeText(text).then(
      () => "copied" as const,
      () => "failed" as const
    )
    setSaid(result)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setSaid(undefined), SAID_FOR)
  }
  const copied = said === "copied"
  const Icon = said === "failed" ? XIcon : copied ? CheckIcon : CopyIcon
  const name = said ? SAID[said] : `Copy ${label}`
  return (
    <Button
      variant="ghost"
      size={iconOnly ? "icon-sm" : "sm"}
      data-copy
      data-copied={copied || undefined}
      aria-label={name}
      title={name}
      onClick={() => void copy()}
      className={
        iconOnly
          ? "size-6 text-muted-foreground"
          : "h-6 gap-1 px-2 text-small text-muted-foreground"
      }
    >
      <Icon className={iconOnly ? "size-3" : undefined} />
      {!iconOnly && (said ? SAID[said] : "Copy")}
    </Button>
  )
}
