import type { Status } from "@workbench/host-api"

import { cn } from "@/lib/utils"

/** A Session's Status at a glance: a pulsing ring while working, a dot when idle. */
export function StatusMark({ status }: { status: Status }) {
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center"
    >
      <span
        className={cn(
          status === "working"
            ? "size-2 animate-pulse border border-ink"
            : "size-1 bg-graphite"
        )}
      />
    </span>
  )
}
