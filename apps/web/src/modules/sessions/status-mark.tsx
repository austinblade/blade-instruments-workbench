import type { Status } from "@workbench/host-api"

import { cn } from "@/lib/utils"

/**
 * A Session's Status at a glance, always square: a pulsing straw outline
 * while working, a vermilion square while blocked on a Question, a small
 * square when idle, outlined when it is the Session open.
 */
export function StatusMark({
  status,
  open = false,
}: {
  status: Status
  open?: boolean
}) {
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center"
    >
      <span
        className={cn(
          status === "working" && "size-2 animate-pulse border border-straw",
          status === "blocked" && "size-2 bg-vermilion",
          status === "idle" && !open && "size-1 bg-faint",
          status === "idle" && open && "size-2 border border-graphite"
        )}
      />
    </span>
  )
}
