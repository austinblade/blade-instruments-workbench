import { LockIcon, LockOpenIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useCanvas } from "@/modules/workbench"

import { useSandbox } from "./use-sandbox"

/**
 * Whether the Session's Agent is sandboxed, as a lock in the Composer's
 * row: closed and celadon if it is, open and straw if not. It opens the
 * Sandbox View, which says what the Agent may touch.
 */
export function SandboxLock({ sessionId }: { sessionId: string }) {
  const sandbox = useSandbox(sessionId)
  const canvas = useCanvas()
  if (!sandbox) return null
  const sandboxed = sandbox.state === "sandboxed"
  const label = sandboxed ? "Sandboxed" : "Not sandboxed"
  const Icon = sandboxed ? LockIcon : LockOpenIcon
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={`${label}: what the Agent may touch`}
      data-sandbox-lock={sandbox.state}
      onClick={() => canvas.show("sandbox")}
      className={cn(sandboxed ? "text-celadon" : "text-straw")}
    >
      <Icon aria-hidden />
    </Button>
  )
}
