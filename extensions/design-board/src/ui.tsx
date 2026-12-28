/*
 * The few controls the board draws, in the Workbench's tokens: an
 * Extension can't import the Workbench's components, so these are plain
 * elements with its classes (paper and ink, square corners, 1px rules).
 */

import type { ReactNode } from "react"

export const cn = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(" ")

/** A bordered text button; `primary` is ink on paper reversed. */
export const BUTTON =
  "inline-flex h-6 shrink-0 items-center gap-1 border border-rule bg-paper px-2 text-xs text-ink hover:bg-paper-well disabled:cursor-default disabled:text-faint disabled:hover:bg-paper [&_svg]:size-3"
export const PRIMARY =
  "inline-flex h-6 shrink-0 items-center gap-1 border border-ink bg-ink px-2 text-xs text-paper hover:bg-graphite disabled:cursor-default disabled:border-faint disabled:bg-faint [&_svg]:size-3"
/** A card over the board. */
export const CARD = "border border-rule bg-paper text-ink"
export const FIELD =
  "w-full border border-graphite bg-paper px-2 py-1 text-small text-ink outline-offset-2 placeholder:text-faint hover:border-ink focus-visible:outline focus-visible:outline-ring"

export function IconButton({
  label,
  title,
  onClick,
  disabled,
  pressed,
  className,
  children,
}: {
  readonly label: string
  readonly title?: string
  readonly onClick?: () => void
  readonly disabled?: boolean
  readonly pressed?: boolean
  readonly className?: string
  readonly children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title ?? label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-6 min-w-6 shrink-0 items-center justify-center gap-1 px-1 text-graphite hover:bg-paper-well hover:text-ink disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent aria-pressed:bg-ink aria-pressed:text-paper aria-pressed:hover:bg-ink [&_svg]:size-4",
        className
      )}
    >
      {children}
    </button>
  )
}

/** A row of pressed-or-not buttons, one chosen: the tools, the viewports. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChoose,
  disabled,
}: {
  readonly label: string
  readonly value: T | undefined
  readonly options: readonly {
    id: T
    label: string
    title?: string
    icon: ReactNode
    extra?: ReactNode
  }[]
  readonly onChoose: (id: T) => void
  readonly disabled?: boolean
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center border border-rule"
    >
      {options.map((option) => (
        <IconButton
          key={option.id}
          label={option.label}
          title={option.title}
          pressed={value === option.id}
          disabled={disabled}
          onClick={() => onChoose(option.id)}
        >
          {option.icon}
          {option.extra}
        </IconButton>
      ))}
    </div>
  )
}
