import type { Status } from "@workbench/host-api"

import { cn } from "@/lib/utils"

/**
 * A Session's Status at a glance, always square: a straw outline while
 * working, pulsing unless motion is reduced; a vermilion square while
 * blocked on a Question; a celadon square when what it finished is unread,
 * and a small faint square when idle. The open Session's row says it is
 * open by itself, so its mark needs no outline that would read as working.
 * The mark is for the eye: `statusText` says the same to a screen reader.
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
          status === "working" &&
            "size-2 animate-pulse border border-straw motion-reduce:animate-none",
          status === "blocked" && "size-2 bg-vermilion",
          idle && !open && unread && "size-2 bg-celadon",
          idle && (open || !unread) && "size-1 bg-faint"
        )}
      />
    </span>
  )
}

/** What a Status mark shows, in words, to follow a Session's name. */
export function statusText(status: Status, unread = false) {
  if (status === "blocked") return ", blocked on a Question"
  if (status === "working") return ", working"
  return unread ? ", unread" : ""
}

/** `statusText`, for screen readers only. */
export function StatusText({
  status,
  unread,
}: {
  status: Status
  unread?: boolean
}) {
  const text = statusText(status, unread)
  return text ? <span className="sr-only">{text}</span> : null
}
