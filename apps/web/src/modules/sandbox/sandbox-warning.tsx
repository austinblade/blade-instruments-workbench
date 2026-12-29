import { Button } from "@/components/ui/button"
import { useCanvas } from "@/modules/workbench"

import { useSandbox } from "./use-sandbox"

/**
 * Said at the top of a Session whose Agent isn't sandboxed: it can read
 * and change anything I can. Why opens the Sandbox View.
 */
export function SandboxWarning({ sessionId }: { sessionId: string }) {
  const sandbox = useSandbox(sessionId)
  const canvas = useCanvas()
  if (sandbox?.state !== "unsandboxed") return null
  return (
    <div
      role="status"
      data-sandbox-warning
      className="flex shrink-0 items-center gap-2 border-b border-straw px-4 py-2 text-small text-straw"
    >
      <span className="flex-1">
        This Agent isn’t sandboxed: it can read and change anything you can.
      </span>
      <Button
        type="button"
        variant="link"
        size="sm"
        onClick={() => canvas.show("sandbox")}
      >
        Why?
      </Button>
    </div>
  )
}
