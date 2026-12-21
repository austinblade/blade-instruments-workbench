import type { Status } from "@workbench/host-api"

import { cn } from "@/lib/utils"

/**
 * A Session's Status at a glance, always square: a pulsing straw outline
 * while working, a vermilion square while blocked on a Question, a small
 * square when idle, outlined when it is the Session open, and a celadon
 * square when what it finished is unread.
 */
export function StatusMark({
  status,
  open = false,
  unread = false,
}: {
  status: Status
  open?: boolean
  unread?: boolean
}) {
  const idle = status === "idle"
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center"
    >
      <span
        className={cn(
          status === "working" && "size-2 animate-pulse border border-straw",
          status === "blocked" && "size-2 bg-vermilion",
          idle && open && "size-2 border border-graphite",
          idle && !open && unread && "size-2 bg-celadon",
          idle && !open && !unread && "size-1 bg-faint"
        )}
      />
    </span>
  )
}
