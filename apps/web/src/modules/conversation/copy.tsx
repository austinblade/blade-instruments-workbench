import { CheckIcon, CopyIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"

/** How long Copy says "Copied" before it is Copy again. */
const SAID_FOR = 1500

/**
 * A Copy button for `text`: it puts it on the clipboard, and reads
 * "Copied" for a moment. `label` names what it copies, for a screen reader.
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
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), SAID_FOR)
  }
  return (
    <Button
      variant="ghost"
      size={iconOnly ? "icon-sm" : "sm"}
      data-copy
      data-copied={copied || undefined}
      aria-label={copied ? "Copied" : `Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      onClick={() => void copy()}
      className={
        iconOnly
          ? "text-muted-foreground"
          : "h-6 gap-1 px-2 text-small text-muted-foreground"
      }
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {!iconOnly && (copied ? "Copied" : "Copy")}
    </Button>
  )
}
