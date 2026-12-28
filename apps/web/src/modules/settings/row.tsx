import type { ReactNode } from "react"

/** One setting: what it is and says on the left, its control on the right. */
export function Row({
  title,
  titleId,
  says,
  meta,
  mark,
  live = false,
  action,
  children,
}: {
  title: string
  titleId?: string
  says: string
  meta?: ReactNode
  /** The square before the title: an Update ready, installing or failed. */
  mark?: UpdateMark
  /** Whether what it says changes as an Update goes. */
  live?: boolean
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6 last:border-b-0 last:pb-0">
      <div className="flex min-w-0 max-w-dialog flex-col gap-1">
        <p
          id={titleId}
          data-update-title
          className="flex items-center gap-2 text-body font-medium text-foreground"
        >
          {mark && <Mark mark={mark} />}
          {title}
        </p>
        <p
          data-update-says
          role={live ? "status" : undefined}
          className="text-small text-muted-foreground"
        >
          {says}
        </p>
        {children}
        {meta && (
          <p className="font-mono text-xs text-muted-foreground">{meta}</p>
        )}
      </div>
      {action}
    </div>
  )
}

export type UpdateMark = "ready" | "installing" | "failed"

/** An Update's square: filled when ready, hollow installing, red failed. */
export function Mark({ mark }: { mark: UpdateMark }) {
  const look = {
    ready: "bg-celadon",
    installing: "border border-celadon",
    failed: "bg-vermilion",
  }[mark]
  return <span aria-hidden className={`size-2 shrink-0 ${look}`} />
}
