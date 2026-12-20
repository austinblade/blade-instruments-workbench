import * as React from 'react'
import { cn } from '@/lib/utils'
import { Slot, ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'

import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

type Side = 'left' | 'right'

/**
 * Places an element measured at runtime (a drop line between two items) by
 * writing its style through a ref, since its position is not a class.
 */
function place(style: Partial<Pick<CSSStyleDeclaration, 'top' | 'left' | 'height'>>) {
  return (element: HTMLElement | null) => {
    if (element) Object.assign(element.style, style)
  }
}
type Orientation = 'vertical' | 'horizontal'

const ActivityBarContext = React.createContext<{
  side: Side
  orientation: Orientation
}>({ side: 'left', orientation: 'vertical' })

/**
 * The icon-only rail beside a side panel — VS Code's activity bar. Holds
 * `ActivityBarViews` and an `ActivityBarFooter`. Most pages want
 * `WorkbenchRail`, which builds one from the workbench's views; use these
 * parts directly only for a shell it cannot describe, inside a
 * `TooltipProvider`.
 *
 * `orientation="horizontal"` lays the same parts out as a grid of tiles
 * across the top of a side panel instead — Arc's pinned tabs. The views and
 * the footer's actions share the one grid, wrapping as the panel narrows.
 */
function ActivityBar({
  side = 'left',
  orientation = 'vertical',
  className,
  children,
  ...props
}: React.ComponentProps<'nav'> & {
  side?: Side
  orientation?: Orientation
}) {
  return (
    <ActivityBarContext.Provider value={{ side, orientation }}>
      <nav
        data-slot="activity-bar"
        data-side={side}
        data-orientation={orientation}
        className={cn(
          orientation === 'vertical'
            ? 'flex h-full w-12 shrink-0 flex-col bg-sidebar py-1 text-sidebar-foreground'
            : 'relative grid shrink-0 grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2 bg-sidebar px-2 py-1 text-sidebar-foreground',
          className,
        )}
        {...props}
      >
        {children}
      </nav>
    </ActivityBarContext.Provider>
  )
}

/**
 * The drag type a rail sets and accepts. Rails with the same `group` trade
 * views; anything else dragged over a rail is ignored. Browsers lowercase
 * drag types, so the group is folded to a safe lowercase form first.
 */
function viewDragType(group = '') {
  const scope = group.toLowerCase().replace(/[^a-z0-9]/g, '')
  return `application/x-activity-bar-view${scope ? `-${scope}` : ''}`
}

const ActivityBarViewsContext = React.createContext<{
  dragType: string | undefined
}>({ dragType: undefined })

/**
 * The views: a single-select toggle group rather than tabs, because "nothing
 * selected" is how the rail says its panel is collapsed. Always controlled.
 *
 * With `onMove`, items can be dragged — within this rail to reorder, or onto
 * another rail with the same `group` to change sides. The rail only reports
 * where a view was dropped; which list it belongs to is the caller's state,
 * because moving between rails changes two lists at once.
 */
function ActivityBarViews({
  value,
  onValueChange,
  onMove,
  group,
  className,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof ToggleGroupPrimitive.Root>,
  'type' | 'value' | 'defaultValue' | 'onValueChange' | 'orientation'
> & {
  /** The selected view, or `""` when the panel is collapsed. */
  value: string
  onValueChange: (value: string) => void
  /**
   * A view was dropped here. `index` is where it now sits in this rail's
   * list, counted after it has left its old place — ready to `splice` in.
   */
  onMove?: (id: string, index: number) => void
  /** Rails that trade views share a group, so two workbenches on a page do not. */
  group?: string
}) {
  const { orientation } = React.useContext(ActivityBarContext)
  const horizontal = orientation === 'horizontal'
  const dragType = onMove ? viewDragType(group) : undefined
  // Where the dragged view would land, and where to draw the line for it:
  // across the rail between two icons, or down the grid between two tiles.
  const [drop, setDrop] = React.useState<{
    index: number
    top: number
    left?: number
    height?: number
  }>()

  // Which gap between items the pointer is nearest, and the final index a
  // view dropped there ends up at. A view dragged within its own rail leaves
  // a hole, so a gap below it is one less; the two gaps either side of it
  // are where it already is, and are not a move at all. In a grid the gaps
  // run in reading order: before the first tile the pointer is above, or
  // left of the middle of on its own row.
  const dropTarget = (event: React.DragEvent<HTMLDivElement>) => {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-slot=activity-bar-item]'))
    let gap = items.findIndex((item) => {
      const rect = item.getBoundingClientRect()
      if (!horizontal) return event.clientY < rect.top + rect.height / 2
      return event.clientY < rect.top || (event.clientY <= rect.bottom && event.clientX < rect.left + rect.width / 2)
    })
    if (gap === -1) gap = items.length
    const from = items.findIndex((item) => item.hasAttribute('data-dragging'))
    if (from !== -1 && (gap === from || gap === from + 1)) return undefined
    const index = from !== -1 && from < gap ? gap - 1 : gap
    const last = items.at(-1)
    if (horizontal) {
      const at = items[gap] ?? last
      if (!at) return { index, top: 0, left: 0, height: 0 }
      // Half the grid's gap before a tile, or after the last one.
      const left = items[gap] ? at.offsetLeft - 4 : at.offsetLeft + at.offsetWidth + 4
      return { index, top: at.offsetTop, left, height: at.offsetHeight }
    }
    const top = gap < items.length ? items[gap].offsetTop : last ? last.offsetTop + last.offsetHeight : 0
    return { index, top }
  }

  return (
    <ActivityBarViewsContext.Provider value={{ dragType }}>
      <ToggleGroupPrimitive.Root
        data-slot="activity-bar-views"
        data-drop-target={drop ? '' : undefined}
        type="single"
        orientation="vertical"
        value={value}
        onValueChange={onValueChange}
        // `flex-1` so the empty run below the last icon still takes a drop —
        // a rail with nothing left in it is otherwise impossible to refill.
        // In a grid it is `contents`, so its tiles and the footer's share the
        // bar's columns; the bar is what the drop line is placed against.
        className={cn(horizontal ? 'contents' : 'relative flex flex-1 flex-col', className)}
        onDragOver={(event) => {
          if (!dragType || !event.dataTransfer.types.includes(dragType)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          const next = dropTarget(event)
          if (next?.index !== drop?.index || next?.top !== drop?.top || next?.left !== drop?.left) setDrop(next)
        }}
        onDragLeave={(event) => {
          // Leaving for one of our own items is not leaving.
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDrop(undefined)
        }}
        onDrop={(event) => {
          const id = dragType && event.dataTransfer.getData(dragType)
          setDrop(undefined)
          if (!onMove || !id) return
          event.preventDefault()
          const target = dropTarget(event)
          if (target) onMove(id, target.index)
        }}
        {...props}
      >
        {children}
        {drop &&
          (horizontal ? (
            <div
              aria-hidden
              ref={place({ top: `${drop.top}px`, left: `${drop.left}px`, height: `${drop.height}px` })}
              className="pointer-events-none absolute w-px -translate-x-1/2 bg-primary"
            />
          ) : (
            <div
              aria-hidden
              // The line sits between two icons, so it is placed by measurement.
              ref={place({ top: `${drop.top}px` })}
              className="pointer-events-none absolute inset-x-2 h-px -translate-y-1/2 bg-primary"
            />
          ))}
      </ToggleGroupPrimitive.Root>
    </ActivityBarViewsContext.Provider>
  )
}

// Shared by toggles and plain buttons, so a settings button at the foot of the
// rail sits on the same grid as the views above it. Selection is read from
// `aria-checked`, not `data-state=on`: the tooltip trigger wrapping each item
// writes its own `data-state` over the toggle's.
// The focus outline is drawn inside the button: the rail is exactly as wide as
// its buttons, and the shell around it usually clips at its edge.
const activityBarButtonClass =
  "relative flex size-12 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline focus-visible:outline-ring focus-visible:-outline-offset-4 aria-checked:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5"

// A tile in the horizontal grid. Every tile sits in the well, and the selected
// view (or an action that is the current page) is ruled round in graphite on
// the panel's own paper, rather than a bar on an edge it no longer has.
const activityBarTileClass =
  "relative flex h-9 min-w-0 items-center justify-center border border-transparent bg-sidebar-accent text-muted-foreground transition-colors outline-offset-2 hover:border-rule hover:text-foreground focus-visible:text-foreground focus-visible:outline focus-visible:outline-ring aria-checked:border-graphite aria-checked:bg-sidebar aria-checked:text-sidebar-accent-foreground aria-[current=page]:border-graphite aria-[current=page]:bg-sidebar aria-[current=page]:text-sidebar-accent-foreground data-dragging:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

type BadgeProps = {
  /**
   * Something waiting in this view: a count, or `true` for a dot. `0` and
   * `false` show nothing, so a count can be passed straight through.
   */
  badge?: number | boolean
  /**
   * What the badge means — "3 pending changes". It joins the label in the
   * tooltip and the accessible name; without it a screen reader hears only
   * the number, or nothing for a dot.
   */
  badgeLabel?: string
}

function hasBadge(badge: BadgeProps['badge']) {
  return typeof badge === 'number' ? badge > 0 : Boolean(badge)
}

/** The accessible name: the label, then what the badge says if it shows. */
function badgedLabel(label: string, { badge, badgeLabel }: BadgeProps) {
  if (!hasBadge(badge)) return label
  return `${label}, ${badgeLabel ?? (typeof badge === 'number' ? badge : 'new')}`
}

// Bottom-right of the icon on either rail, as in VS Code: it is where the
// eye looks for a count, not a hint at which side the panel is on. The
// outline is the rail's own colour, so the badge reads as cut out of the icon
// rather than stuck on it.
// On a tile it is the top-right corner instead, which a wide, short tile
// has room for without covering the icon.
function ActivityBarBadge({ badge }: Pick<BadgeProps, 'badge'>) {
  const { orientation } = React.useContext(ActivityBarContext)
  if (!hasBadge(badge)) return null
  const count = typeof badge === 'number'
  return (
    <span
      aria-hidden
      data-slot="activity-bar-badge"
      className={cn(
        'pointer-events-none absolute bg-primary outline outline-sidebar',
        count &&
          'flex h-4 items-center justify-center px-1 font-pixel text-pixel-label text-primary-foreground tabular-nums',
        orientation === 'horizontal'
          ? count
            ? '-top-2 -right-2'
            : 'top-1 right-1 size-2'
          : count
            ? 'right-1 bottom-2'
            : 'right-3 bottom-3 size-2',
      )}
    >
      {typeof badge === 'number' && (badge > 99 ? '99+' : badge)}
    </span>
  )
}

function ActivityBarTooltipContent({
  label,
  badgeLabel,
  shortcut,
}: {
  label: string
  badgeLabel?: string
  shortcut?: React.ReactNode
}) {
  const { side, orientation } = React.useContext(ActivityBarContext)
  return (
    <TooltipContent side={orientation === 'horizontal' ? 'bottom' : side === 'left' ? 'right' : 'left'}>
      {badgeLabel ? `${label} · ${badgeLabel}` : label}
      {shortcut}
    </TooltipContent>
  )
}

/**
 * One view's icon. Draggable when its `ActivityBarViews` has `onMove`; give it
 * a `menu` too, since dragging has no keyboard path.
 */
function ActivityBarItem({
  label,
  shortcut,
  badge,
  badgeLabel,
  menu,
  value,
  className,
  children,
  onDragStart,
  onDragEnd,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  BadgeProps & {
    /** Names the icon for screen readers and in the tooltip. */
    label: string
    shortcut?: React.ReactNode
    /**
     * `ContextMenuItem`s for a right-click menu. The keyboard's way to do what
     * dragging does: a drag cannot be started without a pointer.
     */
    menu?: React.ReactNode
  }) {
  const { side, orientation } = React.useContext(ActivityBarContext)
  const { dragType } = React.useContext(ActivityBarViewsContext)
  const [dragging, setDragging] = React.useState(false)

  const item = (
    <ToggleGroupPrimitive.Item
      data-slot="activity-bar-item"
      data-dragging={dragging || undefined}
      aria-label={badgedLabel(label, { badge, badgeLabel })}
      value={value}
      draggable={dragType ? true : undefined}
      onDragStart={(event) => {
        onDragStart?.(event)
        if (!dragType) return
        event.dataTransfer.setData(dragType, value)
        event.dataTransfer.effectAllowed = 'move'
        setDragging(true)
      }}
      onDragEnd={(event) => {
        onDragEnd?.(event)
        setDragging(false)
      }}
      className={cn(
        orientation === 'horizontal'
          ? activityBarTileClass
          : [
              activityBarButtonClass,
              // The marker sits on the edge facing away from the panel, as in
              // VS Code, so it reads as "this is the one open over there".
              'before:absolute before:inset-y-2 before:w-px before:bg-primary before:opacity-0 before:transition-opacity aria-checked:before:opacity-100 data-dragging:opacity-40',
              side === 'left' ? 'before:left-0' : 'before:right-0',
            ],
        className,
      )}
      {...props}
    >
      {children}
      <ActivityBarBadge badge={badge} />
    </ToggleGroupPrimitive.Item>
  )

  const withTooltip = (trigger: React.ReactNode) => (
    <Tooltip>
      <TooltipTrigger asChild>{trigger}</TooltipTrigger>
      <ActivityBarTooltipContent
        label={label}
        badgeLabel={hasBadge(badge) ? badgeLabel : undefined}
        shortcut={shortcut}
      />
    </Tooltip>
  )

  if (!menu) return withTooltip(item)

  return (
    <ContextMenu>
      {withTooltip(<ContextMenuTrigger asChild>{item}</ContextMenuTrigger>)}
      <ContextMenuContent>{menu}</ContextMenuContent>
    </ContextMenu>
  )
}

/**
 * Pinned to the bottom of the rail. Holds actions, not views. In a
 * horizontal bar its actions follow the views in the same grid.
 */
function ActivityBarFooter({ className, ...props }: React.ComponentProps<'div'>) {
  const { orientation } = React.useContext(ActivityBarContext)
  return (
    <div
      data-slot="activity-bar-footer"
      className={cn(orientation === 'horizontal' ? 'contents' : 'flex flex-col', className)}
      {...props}
    />
  )
}

/**
 * A plain button on the rail's grid, for the footer — settings, account.
 * `asChild` puts it on the child instead, so a router's link can be one; the
 * child's own children become the icon, and the badge is added beside them.
 */
function ActivityBarAction({
  label,
  badge,
  badgeLabel,
  asChild = false,
  className,
  children,
  ...props
}: React.ComponentProps<'button'> & BadgeProps & { label: string; asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  const { orientation } = React.useContext(ActivityBarContext)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Comp
          type={asChild ? undefined : 'button'}
          data-slot="activity-bar-action"
          aria-label={badgedLabel(label, { badge, badgeLabel })}
          className={cn(orientation === 'horizontal' ? activityBarTileClass : activityBarButtonClass, className)}
          {...props}
        >
          <Slot.Slottable>{children}</Slot.Slottable>
          <ActivityBarBadge badge={badge} />
        </Comp>
      </TooltipTrigger>
      <ActivityBarTooltipContent label={label} badgeLabel={hasBadge(badge) ? badgeLabel : undefined} />
    </Tooltip>
  )
}

export { ActivityBar, ActivityBarAction, ActivityBarFooter, ActivityBarItem, ActivityBarViews }
