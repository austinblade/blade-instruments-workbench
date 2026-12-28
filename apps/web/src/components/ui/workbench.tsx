import * as React from 'react'
import { useControllableState } from '@radix-ui/react-use-controllable-state'
import type { PanelImperativeHandle, PanelSize } from 'react-resizable-panels'
import { Maximize2Icon, Minimize2Icon, MoveHorizontalIcon, PlusIcon, XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ResizableHandle, ResizablePanel } from '@/components/ui/resizable'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

import { ActivityBar, ActivityBarItem, ActivityBarViews } from '@/components/ui/activity-bar'
import { SidePanel } from '@/components/ui/side-panel'

type WorkbenchSide = 'left' | 'right'
type WorkbenchLayout = Record<WorkbenchSide, string[]>
/**
 * How a side draws its views: `"rail"`, an activity bar and one view at a
 * time, or `"tabs"`, a strip of open tabs over the showing one.
 */
type WorkbenchMode = 'rail' | 'tabs'
/**
 * A tabs side's open tabs, in strip order, and the one showing. May name
 * views that are absent right now: they keep their tab, undrawn, until they
 * return.
 */
type WorkbenchTabs = { ids: string[]; showing?: string }

const NO_TABS: WorkbenchTabs = { ids: [] }

type WorkbenchView = {
  id: string
  /** Names the icon in its tooltip and for screen readers. */
  label: string
  icon: React.ReactNode
  /** Shown in the tooltip, e.g. `"⇧⌘E"`. Display only; it binds nothing. */
  shortcut?: string
  /**
   * A count on the rail icon or the tab, or `true` for a dot. See
   * `ActivityBarItem`.
   */
  badge?: number | boolean
  /** What the badge means, for the tooltip and screen readers. */
  badgeLabel?: string
  /**
   * Where the view goes the first time the layout sees it. After that the
   * layout says, so a view the user has moved stays moved. Defaults to left.
   */
  defaultSide?: WorkbenchSide
  /** The panel body: usually a `SidePanelHeader` and a `SidePanelContent`. */
  content: React.ReactNode
}

const OTHER_SIDE = { left: 'right', right: 'left' } as const
const SIDE_NAME = { left: 'primary side bar', right: 'secondary side bar' }

/**
 * Places an element measured at runtime (a drop line between two tabs, a
 * scroll bar's thumb) by
 * writing its style through a ref, since its position is not a class.
 */
function place(style: Partial<Pick<CSSStyleDeclaration, 'left' | 'width'>>) {
  return (element: HTMLElement | null) => {
    if (element) Object.assign(element.style, style)
  }
}

/**
 * The stored layout with every present view in it. An id the layout has never
 * seen joins the end of its view's `defaultSide`. An id whose view is absent
 * keeps its place, so a view that comes and goes — one that belongs to the
 * open document — returns to where the user put it, and a layout saved while
 * it was away still has it.
 */
function placeViews(layout: WorkbenchLayout, views: WorkbenchView[]) {
  const seen = new Set<string>()
  const keep = (id: string) => !seen.has(id) && seen.add(id)
  const placed = {
    left: layout.left.filter(keep),
    right: layout.right.filter(keep),
  }
  for (const view of views) if (!seen.has(view.id)) placed[view.defaultSide ?? 'left'].push(view.id)
  return placed
}

function isEditable(target: EventTarget | null) {
  return (
    target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select') !== null)
  )
}

function useViewportBelow(width: number | undefined) {
  const query = width ? `(max-width: ${width - 1}px)` : undefined
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!query) return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return React.useSyncExternalStore(
    subscribe,
    () => (query ? window.matchMedia(query).matches : false),
    () => false,
  )
}

/**
 * One side's state. `docked` is whether its panel is open in the layout —
 * the setting a page persists. `sheet` is the overlay that stands in for the
 * panel below `overlayBelow`; it is transient, starts closed every time the
 * window narrows, and never touches `docked`.
 *
 * `view` survives a collapse, so reopening the panel — by shortcut, or by
 * dragging it back out — shows what was there before. `tabs` is the same
 * for a tabs side, and is the setting a page persists for it.
 */
function useSide(
  side: WorkbenchSide,
  {
    open,
    defaultOpen,
    onOpenChange,
    overlay,
    defaultView,
    tabs: tabsProp,
    defaultTabs,
    onTabsChange,
  }: {
    open: boolean | undefined
    defaultOpen: boolean
    onOpenChange: ((side: WorkbenchSide, open: boolean) => void) | undefined
    overlay: boolean
    defaultView: string
    tabs: WorkbenchTabs | undefined
    defaultTabs: WorkbenchTabs
    onTabsChange: ((side: WorkbenchSide, tabs: WorkbenchTabs) => void) | undefined
  },
) {
  const panelRef = React.useRef<PanelImperativeHandle>(null)
  // The width the panel was last open at, in pixels. A panel that starts
  // collapsed has none and `expand()` would stop at its `minSize`, so
  // opening always resizes to this, or to `defaultSize` before there is one.
  const sizeRef = React.useRef<number>(undefined)
  // The same width, handed over when the panel unmounts so the next mount
  // can start at it. State rather than the ref, because a mount reads it.
  const [lastSize, setLastSize] = React.useState<number>()
  const [view, setView] = React.useState(defaultView)
  const [docked, setDocked] = useControllableState({
    prop: open,
    defaultProp: defaultOpen,
    onChange: (next) => onOpenChange?.(side, next),
  })
  const [tabs, setTabs] = useControllableState({
    prop: tabsProp,
    defaultProp: defaultTabs,
    onChange: (next) => onTabsChange?.(side, next),
  })
  const [sheet, setSheet] = React.useState(false)
  const [wasOverlay, setWasOverlay] = React.useState(overlay)
  if (overlay !== wasOverlay) {
    setWasOverlay(overlay)
    setSheet(false)
  }

  return {
    panelRef,
    sizeRef,
    lastSize,
    setLastSize,
    view,
    setView,
    docked,
    setDocked,
    tabs,
    setTabs,
    open: overlay ? sheet : docked,
    setOpen: overlay ? setSheet : setDocked,
  }
}

type WorkbenchContextValue = {
  views: WorkbenchView[]
  /** Present views only, in rail order. */
  layout: WorkbenchLayout
  mode: Record<WorkbenchSide, WorkbenchMode>
  /** A tabs side's drawn tabs — open and present — in strip order. */
  tabs: Record<WorkbenchSide, string[]>
  sides: Record<WorkbenchSide, ReturnType<typeof useSide>>
  /**
   * The view each side is showing, or `""` if it has none — on a tabs side,
   * when no tab is open and its launcher shows.
   */
  view: Record<WorkbenchSide, string>
  /** Whether each side's panel or sheet is showing. */
  open: Record<WorkbenchSide, boolean>
  /** A side with `hideEmpty` and no views, which draws nothing. */
  hidden: Record<WorkbenchSide, boolean>
  /** The window is under `overlayBelow`, so panels open as sheets. */
  overlay: boolean
  /** The side drawn over the main column, if one is. */
  maximized: WorkbenchSide | null
  /**
   * The side whose maximized layout limits are in place: `maximized`, and
   * after a restore still that side until `settle` says its width is back.
   */
  lifted: WorkbenchSide | null
  settle: () => void
  /** The column between the sides, registered by `WorkbenchMain`. */
  mainRef: React.RefObject<PanelImperativeHandle | null>
  group: string
  setOpen: (side: WorkbenchSide, open: boolean) => void
  toggle: (side: WorkbenchSide) => void
  show: (id: string) => void
  move: (id: string, to: WorkbenchSide, index: number) => void
  closeTab: (id: string) => void
  /** Closes every drawn tab on `id`'s side but `id`. */
  closeOtherTabs: (id: string) => void
  moveTab: (id: string, index: number) => void
  setMaximized: (side: WorkbenchSide | null) => void
}

const WorkbenchContext = React.createContext<WorkbenchContextValue | null>(null)

function useWorkbenchContext() {
  const context = React.useContext(WorkbenchContext)
  if (!context) {
    throw new Error('Workbench parts must be used within a WorkbenchProvider.')
  }
  return context
}

/** The workbench's state, for controls outside the rails — a title bar's toggles. */
function useWorkbench() {
  const {
    layout,
    mode,
    tabs,
    view,
    open,
    hidden,
    overlay,
    maximized,
    setOpen,
    toggle,
    show,
    move,
    closeTab,
    moveTab,
    setMaximized,
  } = useWorkbenchContext()
  return {
    layout,
    mode,
    tabs,
    view,
    open,
    hidden,
    overlay,
    maximized,
    setOpen,
    toggle,
    show,
    move,
    closeTab,
    moveTab,
    setMaximized,
  }
}

/**
 * An editor shell's two sides: an activity bar and a resizable side panel on
 * each, with views that move between them by drag or right-click. The page
 * supplies the views as data and places `WorkbenchRail`, `WorkbenchPanel` and
 * `WorkbenchHandle` for each side; the provider owns which view is where,
 * what each side shows and whether it is open. ⌘B toggles the left side and
 * ⌥⌘B the right, except while typing.
 *
 * A side in `"tabs"` mode has no rail: its panel draws a strip of open tabs
 * over the showing one, and a launcher of every view on that side when none
 * is open. The provider owns which tabs are open, in which order, which is
 * showing, and whether that side is maximized over `WorkbenchMain`.
 */
function WorkbenchProvider({
  views,
  layout: layoutProp,
  defaultLayout,
  onLayoutChange,
  open: openProp,
  defaultOpen,
  onOpenChange,
  mode: modeProp,
  tabs: tabsProp,
  defaultTabs,
  onTabsChange,
  hideEmpty = false,
  overlayBelow,
  shortcuts = true,
  children,
}: {
  /**
   * Every view present right now. Views may come and go — ones that belong
   * to the open document — and a view's `defaultSide` places it the first
   * time the layout sees it.
   */
  views: WorkbenchView[]
  /**
   * Which view ids sit on which side, in rail order. Controlled. May name
   * views that are absent right now; they keep their place for when they
   * return.
   */
  layout?: WorkbenchLayout
  /** Uncontrolled starting layout. Without one, views go to `defaultSide`. */
  defaultLayout?: WorkbenchLayout
  /**
   * Called after any move, with absent views still in it; persist it here to
   * remember the arrangement.
   */
  onLayoutChange?: (layout: WorkbenchLayout) => void
  /** Whether each side's panel is open. A side left out is uncontrolled. */
  open?: Partial<Record<WorkbenchSide, boolean>>
  defaultOpen?: Partial<Record<WorkbenchSide, boolean>>
  /**
   * A side opened or closed — by its rail, a shortcut, `toggle`, or being
   * dragged under its minimum. Not called for the overlay sheets.
   */
  onOpenChange?: (side: WorkbenchSide, open: boolean) => void
  /** How each side draws its views. A side left out is `"rail"`. */
  mode?: Partial<Record<WorkbenchSide, WorkbenchMode>>
  /**
   * A tabs side's open tabs and the one showing. A side left out is
   * uncontrolled. Ignored for a rail side.
   */
  tabs?: Partial<Record<WorkbenchSide, WorkbenchTabs>>
  /** Uncontrolled starting tabs. Without them a tabs side opens none. */
  defaultTabs?: Partial<Record<WorkbenchSide, WorkbenchTabs>>
  /**
   * A tab opened, closed, reordered or shown, with absent views' tabs still
   * in it; persist it here to remember them.
   */
  onTabsChange?: (side: WorkbenchSide, tabs: WorkbenchTabs) => void
  /**
   * A side with no views draws neither its rail nor its panel, rather than a
   * "No views" message. Use `WorkbenchHandle` beside the panel so its
   * separator goes too. The side's open setting is kept for when views return.
   */
  hideEmpty?: boolean
  /**
   * Below this viewport width in pixels, panels leave the layout and open as
   * sheets over it from their own edge. The rails stay.
   */
  overlayBelow?: number
  /** ⌘B toggles the left panel and ⌥⌘B the right, as in VS Code. */
  shortcuts?: boolean
  children: React.ReactNode
}) {
  const [uncontrolledLayout, setUncontrolledLayout] = React.useState(() => defaultLayout ?? { left: [], right: [] })
  const placed = placeViews(layoutProp ?? uncontrolledLayout, views)
  const present = new Set(views.map((view) => view.id))
  const layout = {
    left: placed.left.filter((id) => present.has(id)),
    right: placed.right.filter((id) => present.has(id)),
  }
  const setLayout = (next: WorkbenchLayout) => {
    if (!layoutProp) setUncontrolledLayout(next)
    onLayoutChange?.(next)
  }

  const overlay = useViewportBelow(overlayBelow)
  const sideOptions = (side: WorkbenchSide) => ({
    open: openProp?.[side],
    defaultOpen: defaultOpen?.[side] ?? true,
    onOpenChange,
    overlay,
    defaultView: layout[side][0] ?? '',
    tabs: tabsProp?.[side],
    defaultTabs: defaultTabs?.[side] ?? NO_TABS,
    onTabsChange,
  })
  const left = useSide('left', sideOptions('left'))
  const right = useSide('right', sideOptions('right'))
  const sides = { left, right }
  const mode = {
    left: modeProp?.left ?? 'rail',
    right: modeProp?.right ?? 'rail',
  }

  // A tab is drawn while its view is present and on this side. One whose
  // view is away keeps its place in the stored list, as `placeViews` does.
  const drawn = (side: WorkbenchSide) =>
    mode[side] === 'tabs' ? sides[side].tabs.ids.filter((id) => layout[side].includes(id)) : []
  const tabs = { left: drawn('left'), right: drawn('right') }

  // A side shows the view it last selected while that view is still there,
  // and its first view once it is not — moved away, or gone from `views`. A
  // tabs side does the same over its drawn tabs, and shows nothing — its
  // launcher — with none.
  const showing = (side: WorkbenchSide) => {
    const [ids, selected] =
      mode[side] === 'tabs' ? [tabs[side], sides[side].tabs.showing] : [layout[side], sides[side].view]
    return selected && ids.includes(selected) ? selected : (ids[0] ?? '')
  }
  const view = { left: showing('left'), right: showing('right') }
  const hidden = {
    left: hideEmpty && layout.left.length === 0,
    right: hideEmpty && layout.right.length === 0,
  }
  const open = {
    left: left.open && !hidden.left,
    right: right.open && !hidden.right,
  }

  // Transient: never persisted, and over as soon as its side is not docked.
  const [maximizedSide, setMaximizedSide] = React.useState<WorkbenchSide | null>(null)
  const maximized = maximizedSide && open[maximizedSide] && !overlay ? maximizedSide : null
  const mainRef = React.useRef<PanelImperativeHandle>(null)

  // The limits a maximized side needs — its `maxSize` at 100%, the main
  // column collapsible — must be registered before the layout moves, and
  // must outlast a restore until the side is back to its own width: dropped
  // in the same commit, the library clamps the wide side at once and hands
  // the excess to the other side. So they follow `lifted`, set in render as
  // a side maximizes and cleared by `settle` once it has been resized back.
  const [lifted, setLifted] = React.useState<WorkbenchSide | null>(null)
  if (maximized && lifted !== maximized) setLifted(maximized)
  else if (lifted && (!open[lifted] || overlay)) setLifted(null)
  const settle = React.useCallback(() => setLifted(null), [])

  const sideOf = (id: string): WorkbenchSide | undefined =>
    layout.left.includes(id) ? 'left' : layout.right.includes(id) ? 'right' : undefined

  // Opens `id` as a tab on a tabs side — at the end, if it is not open —
  // or selects it on a rail side.
  const select = (side: WorkbenchSide, id: string) => {
    if (mode[side] === 'rail') return sides[side].setView(id)
    const { ids } = sides[side].tabs
    sides[side].setTabs({
      ids: ids.includes(id) ? ids : [...ids, id],
      showing: id,
    })
  }

  // Closing the showing tab shows its neighbour, the next one first, as a
  // browser does. The side stays open, on its launcher if that was the last.
  const dropTab = (side: WorkbenchSide, id: string) => {
    const { ids, showing } = sides[side].tabs
    if (!ids.includes(id)) return
    const at = tabs[side].indexOf(id)
    sides[side].setTabs({
      ids: ids.filter((other) => other !== id),
      showing: view[side] === id ? (tabs[side][at + 1] ?? tabs[side][at - 1]) : showing,
    })
  }

  const show = (id: string) => {
    const side = sideOf(id)
    if (!side) return
    select(side, id)
    sides[side].setOpen(true)
  }

  const closeTab = (id: string) => {
    const side = sideOf(id)
    if (side && mode[side] === 'tabs') dropTab(side, id)
  }

  // An absent view's tab is not on screen to be one of the others.
  const closeOtherTabs = (id: string) => {
    const side = sideOf(id)
    if (!side || mode[side] !== 'tabs') return
    sides[side].setTabs({
      ids: sides[side].tabs.ids.filter((other) => other === id || !tabs[side].includes(other)),
      showing: id,
    })
  }

  // `index` counts drawn tabs only, after `id` has left its place, as `move`
  // counts present views.
  const moveTab = (id: string, index: number) => {
    const side = sideOf(id)
    if (!side || mode[side] !== 'tabs') return
    const { ids, showing } = sides[side].tabs
    if (!ids.includes(id)) return
    const next = ids.filter((other) => other !== id)
    const before = tabs[side].filter((other) => other !== id)[index]
    next.splice(before === undefined ? next.length : next.indexOf(before), 0, id)
    sides[side].setTabs({ ids: next, showing })
  }

  // `index` counts present views only, as the rail does; it is mapped onto
  // the stored list so absent views around it keep their places.
  const move = (id: string, to: WorkbenchSide, index: number) => {
    const from = sideOf(id)
    if (!from) return
    const next = {
      left: placed.left.filter((other) => other !== id),
      right: placed.right.filter((other) => other !== id),
    }
    const before = next[to].filter((other) => present.has(other))[index]
    next[to].splice(before === undefined ? next[to].length : next[to].indexOf(before), 0, id)
    setLayout(next)
    if (from === to) return
    // A view that changes sides opens there, so you see where it went — as a
    // tab, on a tabs side. The side it left falls back to its first view, or
    // closes with none left; a tabs side drops its tab.
    if (mode[from] === 'tabs') dropTab(from, id)
    select(to, id)
    sides[to].setOpen(true)
    if (!next[from].some((other) => present.has(other))) sides[from].setOpen(false)
  }

  const setOpen = (side: WorkbenchSide, next: boolean) => {
    if (!next && maximizedSide === side) setMaximizedSide(null)
    sides[side].setOpen(next)
  }
  const toggle = (side: WorkbenchSide) => setOpen(side, !open[side])
  // Collapsing the main column hands its width to the panel after it, so
  // only the right side can take it.
  const setMaximized = (side: WorkbenchSide | null) => {
    if (side === 'left') return
    setMaximizedSide(side)
    if (side) sides[side].setOpen(true)
  }

  // Esc gives the main column back. A menu or dialog closing on the same
  // key has already claimed it, and a field may want Esc for itself.
  const onEscape = React.useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    if (isEditable(event.target)) return
    setMaximizedSide(null)
  })
  React.useEffect(() => {
    if (!maximized) return
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [maximized])

  const onKeyDown = React.useEffectEvent((event: KeyboardEvent) => {
    // `code`, not `key`: Option turns B into ∫.
    if (!(event.metaKey || event.ctrlKey) || event.code !== 'KeyB') return
    // ⌘B is bold in a rich-text field, and a field's own handler may have
    // claimed it already.
    if (event.defaultPrevented || isEditable(event.target)) return
    event.preventDefault()
    toggle(event.altKey ? 'right' : 'left')
  })
  React.useEffect(() => {
    if (!shortcuts) return
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [shortcuts])

  const group = React.useId()

  return (
    <WorkbenchContext.Provider
      value={{
        views,
        layout,
        mode,
        tabs,
        sides,
        view,
        open,
        hidden,
        overlay,
        maximized,
        lifted,
        settle,
        mainRef,
        group,
        setOpen,
        toggle,
        show,
        move,
        closeTab,
        closeOtherTabs,
        moveTab,
        setMaximized,
      }}
    >
      <TooltipProvider delayDuration={400}>{children}</TooltipProvider>
    </WorkbenchContext.Provider>
  )
}

/**
 * One side's activity bar: an item per view on that side, draggable to
 * reorder or to change sides, each with a right-click menu that does the same
 * from the keyboard. `menu` adds items to that menu, below the moves.
 *
 * A badge redraws whenever `views` does, folded or not: the rail stays
 * mounted while its panel is collapsed. Only a side hidden by `hideEmpty`
 * has no rail to draw one on. A tabs side draws no rail either: its strip is
 * in its panel.
 *
 * `orientation="horizontal"` draws it as a grid of tiles to place in the
 * panel's own `header` instead of beside it. There it folds and unfolds with
 * the panel, so clicking the selected tile does nothing rather than collapse
 * the panel it sits in: something else has to fold the side — a toggle, ⌘B.
 */
function WorkbenchRail({
  side,
  orientation = 'vertical',
  footer,
  menu,
  onSelect,
  ...props
}: Omit<React.ComponentProps<typeof ActivityBar>, 'side' | 'children' | 'onSelect'> & {
  side: WorkbenchSide
  /** Below the views — `ActivityBarFooter` with `ActivityBarAction`s. */
  footer?: React.ReactNode
  menu?: (view: WorkbenchView) => React.ReactNode
  /**
   * A view chosen on this rail — clicked, or picked by keyboard — and now
   * showing. Not called for a view shown any other way (`show`, a move), nor
   * when clicking the showing view closes its panel.
   */
  onSelect?: (id: string) => void
}) {
  const { views, layout, mode, view, open, hidden, group, setOpen, show, move } = useWorkbenchContext()
  if (hidden[side] || mode[side] === 'tabs') return null
  const ids = layout[side]
  const other = OTHER_SIDE[side]

  return (
    <ActivityBar
      side={side}
      orientation={orientation}
      aria-label={side === 'left' ? 'Primary views' : 'Secondary views'}
      {...props}
    >
      <ActivityBarViews
        value={open[side] || orientation === 'horizontal' ? view[side] : ''}
        onValueChange={(next) => {
          if (!next) {
            if (orientation === 'vertical') setOpen(side, false)
            return
          }
          show(next)
          onSelect?.(next)
        }}
        onMove={(id, index) => move(id, side, index)}
        group={group}
      >
        {ids.map((id, index) => {
          const item = views.find((candidate) => candidate.id === id)
          if (!item) return null
          const extra = menu?.(item)
          return (
            <ActivityBarItem
              key={id}
              value={id}
              label={item.label}
              badge={item.badge}
              badgeLabel={item.badgeLabel}
              shortcut={item.shortcut && <Kbd>{item.shortcut}</Kbd>}
              menu={
                <>
                  <ContextMenuItem onSelect={() => move(id, other, Infinity)}>
                    Move to {SIDE_NAME[other]}
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem disabled={index === 0} onSelect={() => move(id, side, index - 1)}>
                    Move up
                  </ContextMenuItem>
                  <ContextMenuItem disabled={index === ids.length - 1} onSelect={() => move(id, side, index + 1)}>
                    Move down
                  </ContextMenuItem>
                  {extra && (
                    <>
                      <ContextMenuSeparator />
                      {extra}
                    </>
                  )}
                </>
              }
            >
              {item.icon}
            </ActivityBarItem>
          )
        })}
      </ActivityBarViews>
      {footer}
    </ActivityBar>
  )
}

type WorkbenchViewsProps = {
  side: WorkbenchSide
  /**
   * Keep every view on this side mounted and hide the ones not showing, so
   * switching back finds its scroll position and expanded sections as they
   * were. A view that changes sides still starts again.
   */
  keepMounted?: boolean
  /** Shown when every view has been moved off this side. */
  empty?: React.ReactNode
  /**
   * A tabs side's own controls, at the far end of its strip after ⤢ — where
   * a toggle for the side belongs while it is open, so it stays in the
   * window's corner. Ignored on a rail side.
   */
  actions?: React.ReactNode
}

function WorkbenchViews({ side, keepMounted, empty, actions }: WorkbenchViewsProps) {
  const { views, layout, mode, tabs, view, group } = useWorkbenchContext()
  const [pickerOpen, setPickerOpen] = React.useState(false)
  if (mode[side] === 'tabs' && layout[side].length > 0)
    return (
      <>
        <WorkbenchTabStrip
          side={side}
          actions={actions}
          pickerOpen={pickerOpen}
          onPickerOpenChange={setPickerOpen}
        />
        {view[side] ? (
          <div
            role="tabpanel"
            aria-labelledby={tabId(group, side, view[side])}
            className="flex min-h-0 flex-1 flex-col"
          >
            <ShowingView ids={tabs[side]} showing={view[side]} keepMounted={keepMounted} />
          </div>
        ) : (
          <WorkbenchEmptyTabs onOpenPicker={() => setPickerOpen(true)} />
        )}
      </>
    )
  const current = views.find((candidate) => candidate.id === view[side])
  if (!current) return empty ?? <NoViews side={side} />
  return <ShowingView ids={layout[side]} showing={current.id} keepMounted={keepMounted} />
}

function ShowingView({ ids, showing, keepMounted }: { ids: string[]; showing: string; keepMounted?: boolean }) {
  const { views } = useWorkbenchContext()
  if (!keepMounted) return views.find((candidate) => candidate.id === showing)?.content
  return ids.map((id) => (
    <div key={id} data-slot="workbench-view" hidden={id !== showing} className="flex min-h-0 flex-1 flex-col">
      {views.find((candidate) => candidate.id === id)?.content}
    </div>
  ))
}

/**
 * One side's panel: a collapsible `ResizablePanel` showing the view its rail
 * has selected. Sizes are pixels and hold as the window resizes, so the
 * panel between the two sides takes up the slack. Under the provider's
 * `overlayBelow` it becomes a sheet instead, and with `hideEmpty` a side with
 * no views renders nothing.
 *
 * `header` and `footer` stay put above and below whichever view is showing,
 * in the sheet as in the panel — a horizontal `WorkbenchRail` goes in the
 * header, so a side can be one wide column with its views pinned on top.
 */
function WorkbenchPanel({
  side,
  keepMounted,
  empty,
  actions,
  header,
  footer,
  ...props
}: Omit<
  React.ComponentProps<typeof ResizablePanel>,
  'panelRef' | 'onResize' | 'collapsible' | 'defaultSize' | 'children'
> &
  WorkbenchViewsProps & {
    /** Above the showing view: a title row, a horizontal rail. */
    header?: React.ReactNode
    /** Below the showing view, at the panel's foot. */
    footer?: React.ReactNode
    /**
     * Width when open, in pixels, until the panel has been open at another.
     * Feed back what `onSizeChange` reported to restore a saved width. Read
     * when the panel mounts; changing it later does not move an open panel.
     */
    defaultSize: number
    /** The open width in pixels, as it changes. Not called while collapsed. */
    onSizeChange?: (size: number) => void
  }) {
  const { hidden, overlay } = useWorkbenchContext()
  const views = (
    <>
      {header}
      <WorkbenchViews side={side} keepMounted={keepMounted} empty={empty} actions={actions} />
      {footer && <div className="mt-auto shrink-0">{footer}</div>}
    </>
  )
  if (hidden[side]) return null
  if (overlay) return <WorkbenchSheet side={side}>{views}</WorkbenchSheet>
  return (
    <DockedPanel side={side} {...props}>
      {views}
    </DockedPanel>
  )
}

/**
 * The open setting is the source of truth and the panel follows it. But a
 * panel can also close without asking — dragged under its `minSize`, it
 * collapses itself — so what the panel reports is written back, and a
 * controlled `open` that refuses the change sends the panel back out.
 */
function DockedPanel({
  side,
  defaultSize,
  onSizeChange,
  children,
  ...props
}: Omit<React.ComponentProps<typeof WorkbenchPanel>, 'keepMounted' | 'empty' | 'actions' | 'header' | 'footer'> & {
  children: React.ReactNode
}) {
  const { sides, maximized, lifted, settle, mainRef } = useWorkbenchContext()
  const { panelRef, sizeRef, lastSize, setLastSize, docked, setDocked } = sides[side]
  const [collapsed, setCollapsed] = React.useState(!docked)
  const isMaximized = maximized === side
  const isLifted = lifted === side

  // A panel coming back — from `hideEmpty`, or from being a sheet — mounts
  // at the width it last had. Spell it as the panel's own `defaultSize`
  // rather than an imperative `resize()`: on remount the imperative path can
  // race the group registering this panel and throw "Layout not found".
  // Taken once: the library re-registers a panel whose `defaultSize`
  // changes, which drops a drag in progress — and a caller that feeds
  // `onSizeChange` back into `defaultSize` changes it on every step of one.
  const [initialSize] = React.useState(() => (docked ? (lastSize ?? defaultSize) : 0))
  React.useEffect(() => () => setLastSize(sizeRef.current), [sizeRef, setLastSize])

  // A drag that ends collapsed passes through `minSize` on the way, which
  // would be the width it reopens at and the one a page saves. So the width
  // from before the gesture is kept, and a collapse puts it back.
  const beforeRef = React.useRef<number>(undefined)
  React.useEffect(() => {
    const snapshot = () => {
      beforeRef.current = sizeRef.current
    }
    window.addEventListener('pointerdown', snapshot, true)
    window.addEventListener('keydown', snapshot, true)
    return () => {
      window.removeEventListener('pointerdown', snapshot, true)
      window.removeEventListener('keydown', snapshot, true)
    }
  }, [sizeRef])

  React.useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    if (docked && collapsed) panel.resize(sizeRef.current ?? defaultSize)
    else if (!docked && !collapsed) panel.collapse()
  }, [panelRef, sizeRef, docked, collapsed, defaultSize])

  // Maximized, the main column collapses and this side takes its width.
  // Restoring expands the main column and resizes this side back to its own
  // width, and only then are the lifted limits dropped (see `lifted`). Both
  // wait a frame, for the library to register the limits this commit set.
  const wasMaximized = React.useRef(false)
  React.useEffect(() => {
    if (isMaximized === wasMaximized.current) return
    const frame = requestAnimationFrame(() => {
      wasMaximized.current = isMaximized
      if (isMaximized) mainRef.current?.collapse()
      else {
        mainRef.current?.expand()
        panelRef.current?.resize(sizeRef.current ?? defaultSize)
        settle()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [isMaximized, mainRef, panelRef, sizeRef, defaultSize, settle])

  return (
    <ResizablePanel
      id={side}
      groupResizeBehavior="preserve-pixel-size"
      {...props}
      maxSize={isLifted ? '100%' : (props.maxSize ?? '45%')}
      panelRef={panelRef}
      onResize={(size: PanelSize, _id, previous) => {
        const isOpen = size.inPixels > 0
        setCollapsed(!isOpen)
        // The first call is the mount, which says nothing new — and would
        // overwrite the width this remount was seeded with. A maximized
        // width is not this side's width either.
        if (!previous || isLifted) return
        const pixels = isOpen ? Math.round(size.inPixels) : previous.inPixels > 0 ? beforeRef.current : undefined
        if (pixels && pixels !== sizeRef.current) {
          sizeRef.current = pixels
          onSizeChange?.(pixels)
        }
        setDocked(isOpen)
      }}
      collapsible
      defaultSize={initialSize}
    >
      <SidePanel side={side}>{children}</SidePanel>
    </ResizablePanel>
  )
}

function WorkbenchSheet({ side, children }: { side: WorkbenchSide; children: React.ReactNode }) {
  const { views, view, open, setOpen } = useWorkbenchContext()
  const current = views.find((candidate) => candidate.id === view[side])
  return (
    <Sheet open={open[side]} onOpenChange={(next) => setOpen(side, next)}>
      <SheetContent side={side} showCloseButton={false} aria-describedby={undefined} className="gap-0 bg-sidebar">
        <SheetTitle className="sr-only">{current?.label ?? (side === 'left' ? 'Primary side bar' : 'Secondary side bar')}</SheetTitle>
        <SidePanel side={side} className="border-0">
          {children}
        </SidePanel>
      </SheetContent>
    </Sheet>
  )
}

/**
 * The column between the two sides: a `ResizablePanel` that a maximized side
 * collapses to nothing rather than unmounting, so what it holds keeps its
 * scroll and its state. Place it where the page's own panel would go.
 */
function WorkbenchMain(
  props: Omit<React.ComponentProps<typeof ResizablePanel>, 'panelRef' | 'collapsible' | 'collapsedSize'>,
) {
  const { mainRef, maximized, lifted } = useWorkbenchContext()
  return (
    <ResizablePanel
      id="main"
      {...props}
      data-maximized={maximized ?? undefined}
      panelRef={mainRef}
      // Only while a side is maximized: otherwise a drag past `minSize`
      // would fold the page away.
      collapsible={lifted !== null}
      collapsedSize={0}
    />
  )
}

/**
 * The separator beside a `WorkbenchPanel`. A `ResizableHandle` that goes
 * away with its panel — under `hideEmpty`, or as a sheet — rather than
 * leaving a line and a drag target with nothing behind them.
 */
function WorkbenchHandle({ side, ...props }: React.ComponentProps<typeof ResizableHandle> & { side: WorkbenchSide }) {
  const { hidden, overlay } = useWorkbenchContext()
  if (hidden[side] || overlay) return null
  return <ResizableHandle {...props} />
}

// Scoped by the workbench's `group`, so two workbenches on a page with the
// same view ids do not label each other's panels.
function tabId(group: string, side: WorkbenchSide, id: string) {
  return `workbench-tab-${group}-${side}-${id}`.replace(/[^\w-]/g, '_')
}

function hasBadge(badge: WorkbenchView['badge']) {
  return typeof badge === 'number' ? badge > 0 : Boolean(badge)
}

/** A view's name with what its badge says, for a screen reader. */
function badgedLabel({ label, badge, badgeLabel }: WorkbenchView) {
  if (!hasBadge(badge)) return label
  return `${label}, ${badgeLabel ?? (typeof badge === 'number' ? badge : 'new')}`
}

// Inline after a label, where the rail's badge sits on the icon. The same
// count or dot, so a view reads the same on either side.
function ViewBadge({ badge }: Pick<WorkbenchView, 'badge'>) {
  if (!hasBadge(badge)) return null
  return (
    <span
      aria-hidden
      data-slot="workbench-badge"
      className={cn(
        'shrink-0 bg-primary',
        typeof badge === 'number'
          ? 'flex h-4 items-center justify-center px-1 font-pixel text-pixel-label text-primary-foreground tabular-nums'
          : 'size-2',
      )}
    >
      {typeof badge === 'number' && (badge > 99 ? '99+' : badge)}
    </span>
  )
}

/**
 * How much of the tabs beside the showing one stays in view, in pixels:
 * enough for the end of a name, past the room its × takes.
 */
const PEEK = 56

/**
 * A tab strip's scroll bar: the part of the line under the strip that its
 * tabs in view stand over, drawn heavier. It can be dragged, and is only
 * there while the tabs don't fit. For the pointer alone: the keyboard moves
 * by tab.
 */
function StripScrollBar({ listRef, ids }: { listRef: React.RefObject<HTMLDivElement | null>; ids: string[] }) {
  const [thumb, setThumb] = React.useState<{ left: string; width: string }>()
  const grabbed = React.useRef<{ x: number; from: number }>(undefined)
  React.useEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      const { scrollLeft, clientWidth, scrollWidth } = list
      const percent = (pixels: number) => `${(pixels / scrollWidth) * 100}%`
      setThumb(
        scrollWidth > clientWidth + 1 ? { left: percent(scrollLeft), width: percent(clientWidth) } : undefined,
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    for (const child of Array.from(list.children)) observer.observe(child)
    list.addEventListener('scroll', measure)
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', measure)
    }
  }, [listRef, ids])
  if (!thumb) return null
  return (
    <div aria-hidden data-slot="workbench-tabs-scrollbar" className="pointer-events-none absolute inset-x-0 -bottom-px h-2">
      <div
        ref={place(thumb)}
        // Taller than the line it draws, to be easy to grab.
        className="group/thumb pointer-events-auto absolute inset-y-0 flex touch-none flex-col justify-end"
        onPointerDown={(event) => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          grabbed.current = { x: event.clientX, from: listRef.current?.scrollLeft ?? 0 }
        }}
        onPointerMove={(event) => {
          const list = listRef.current
          if (!list || !grabbed.current) return
          const { x, from } = grabbed.current
          list.scrollLeft = from + ((event.clientX - x) * list.scrollWidth) / list.clientWidth
        }}
        onLostPointerCapture={() => (grabbed.current = undefined)}
      >
        <div className="h-px bg-muted-foreground/50 group-hover/strip:bg-muted-foreground group-active/thumb:bg-foreground" />
        <div className="h-px bg-muted-foreground/50 group-hover/strip:bg-muted-foreground group-active/thumb:bg-foreground" />
      </div>
    </div>
  )
}

/**
 * A tabs side's top row: its open tabs followed inline by a searchable +
 * picker that lists offered views and open tabs, then ⤢ to maximize and any
 * caller actions at the far right. Tabs drag to reorder; right-click one for
 * the same from the keyboard, and to move it to the other side.
 */
function WorkbenchTabStrip({
  side,
  actions,
  pickerOpen,
  onPickerOpenChange,
}: {
  side: WorkbenchSide
  actions?: React.ReactNode
  pickerOpen: boolean
  onPickerOpenChange: (open: boolean) => void
}) {
  const {
    views,
    tabs,
    view,
    overlay,
    maximized,
    group,
    show,
    move,
    closeTab,
    closeOtherTabs,
    moveTab,
    setMaximized,
  } = useWorkbenchContext()
  const ids = tabs[side]
  const other = OTHER_SIDE[side]
  const dragType = `application/x-workbench-tab-${group.toLowerCase().replace(/[^a-z0-9]/g, '')}`
  const [dragging, setDragging] = React.useState<string>()
  // Where a dragged tab would land, and where to draw the line for it.
  const [drop, setDrop] = React.useState<{ index: number; left: number }>()
  const listRef = React.useRef<HTMLDivElement>(null)

  // Which gap between tabs the pointer is nearest, and the index a tab
  // dropped there ends up at — `ActivityBarViews`' rule, turned on its side.
  const dropTarget = (event: React.DragEvent<HTMLDivElement>) => {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-slot=workbench-tab]'))
    let gap = items.findIndex((item) => {
      const rect = item.getBoundingClientRect()
      return event.clientX < rect.left + rect.width / 2
    })
    if (gap === -1) gap = items.length
    const last = items.at(-1)
    const left = gap < items.length ? items[gap].offsetLeft : last ? last.offsetLeft + last.offsetWidth : 0
    const from = dragging ? ids.indexOf(dragging) : -1
    if (from !== -1 && (gap === from || gap === from + 1)) return undefined
    return { index: from !== -1 && from < gap ? gap - 1 : gap, left }
  }

  const focusTab = (id: string) => listRef.current?.ownerDocument.getElementById(tabId(group, side, id))?.focus()

  // A tab closed from the keyboard hands focus to the tab shown next, or to
  // the + when none is left, rather than dropping it on the page.
  const refocus = React.useRef(false)
  const closeFromKeyboard = (id: string) => {
    refocus.current = true
    closeTab(id)
  }
  // Before paint, so a second Delete pressed straight after lands on the new tab.
  React.useLayoutEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    if (view[side]) focusTab(view[side])
    else listRef.current?.closest('[data-slot=workbench-tabs]')?.querySelector<HTMLElement>('[data-tab-add]')?.focus()
  })

  // The strip scrolls within itself when its tabs don't fit, and whichever
  // tab is showing is scrolled into view.
  const showing = view[side]
  React.useEffect(() => {
    const list = listRef.current
    const tab = showing ? list?.ownerDocument.getElementById(tabId(group, side, showing))?.parentElement : undefined
    if (!list || !tab) return
    // By hand, not `scrollIntoView`, which would scroll the page as well.
    // The tabs beside it peek out, to show that there are more.
    const peek = Math.max(0, Math.min(PEEK, (list.clientWidth - tab.offsetWidth) / 2))
    const left = tab.offsetLeft - peek
    const right = tab.offsetLeft + tab.offsetWidth + peek
    if (left < list.scrollLeft) list.scrollLeft = left
    else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth
  }, [showing, ids, group, side])

  return (
    <div data-slot="workbench-tabs" data-side={side} className="flex h-10 shrink-0 items-center gap-1 border-b px-2">
      <div className="flex h-full min-w-0 flex-1 items-center gap-1">
        <div className="group/strip relative flex h-full min-w-0 items-center">
          <div
            ref={listRef}
            role="tablist"
            aria-label={side === 'left' ? 'Primary views' : 'Secondary views'}
            data-drop-target={drop ? '' : undefined}
            className="relative flex min-w-0 items-center gap-1 overflow-x-auto scrollbar-none"
            onKeyDown={(event) => {
              // Delete closes the focused tab (Backspace is the Mac's Delete key).
              if (event.key === 'Delete' || event.key === 'Backspace') {
                const id = (event.target as HTMLElement).closest<HTMLElement>('[data-slot=workbench-tab]')?.dataset.tab
                if (!id) return
                event.preventDefault()
                closeFromKeyboard(id)
                return
              }
              if ((event.target as HTMLElement).getAttribute('role') !== 'tab') return
              const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
              if (!step || !view[side]) return
              event.preventDefault()
              const next = ids[(ids.indexOf(view[side]) + step + ids.length) % ids.length]
              show(next)
              focusTab(next)
            }}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(dragType)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              const next = dropTarget(event)
              if (next?.index !== drop?.index || next?.left !== drop?.left) setDrop(next)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) setDrop(undefined)
            }}
            onDrop={(event) => {
              const id = event.dataTransfer.getData(dragType)
              setDrop(undefined)
              if (!id) return
              event.preventDefault()
              const target = dropTarget(event)
              if (target) moveTab(id, target.index)
            }}
          >
            {ids.map((id, index) => {
              const item = views.find((candidate) => candidate.id === id)
              if (!item) return null
              const selected = id === view[side]
              return (
                <ContextMenu key={id}>
                  <ContextMenuTrigger asChild>
                    <div
                      data-slot="workbench-tab"
                      data-tab={id}
                      data-state={selected ? 'active' : 'inactive'}
                      data-dragging={dragging === id || undefined}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(dragType, id)
                        event.dataTransfer.effectAllowed = 'move'
                        setDragging(id)
                      }}
                      onDragEnd={() => setDragging(undefined)}
                      // A middle click closes, as in a browser.
                      onAuxClick={(event) => {
                        if (event.button === 1) closeTab(id)
                      }}
                      // Tabs keep their names, and the strip scrolls: squeezed,
                      // two with alike names would read the same.
                      className="group/tab relative flex h-7 max-w-56 shrink-0 items-center border border-transparent bg-sidebar-accent/50 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground data-dragging:opacity-40 data-[state=active]:border-border data-[state=active]:bg-sidebar-accent data-[state=active]:text-foreground"
                    >
                      <button
                        type="button"
                        role="tab"
                        id={tabId(group, side, id)}
                        aria-selected={selected}
                        aria-label={badgedLabel(item)}
                        aria-keyshortcuts="Delete"
                        tabIndex={selected ? 0 : -1}
                        onClick={() => show(id)}
                        // Inside the strip, which scrolls and so clips an outline drawn outside.
                        className="flex h-full min-w-0 items-center gap-2 pr-1 pl-2 text-small font-medium focus-visible:-outline-offset-1 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
                      >
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                        <ViewBadge badge={item.badge} />
                      </button>
                      {/* The showing tab's close is the next Tab stop after it;
                          the others are reached by showing them first. */}
                      <button
                        type="button"
                        data-slot="workbench-tab-close"
                        aria-label={`Close ${item.label}`}
                        tabIndex={selected ? 0 : -1}
                        onClick={(event) => (event.detail === 0 ? closeFromKeyboard(id) : closeTab(id))}
                        className="mr-1 flex size-5 shrink-0 items-center justify-center opacity-0 group-focus-within/tab:opacity-100 group-hover/tab:opacity-100 group-data-[state=active]/tab:opacity-100 hover:bg-background focus-visible:-outline-offset-1 [&_svg]:size-3"
                      >
                        <XIcon />
                      </button>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem onSelect={() => closeTab(id)}>Close</ContextMenuItem>
                    <ContextMenuItem disabled={ids.length === 1} onSelect={() => closeOtherTabs(id)}>
                      Close others
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem disabled={index === 0} onSelect={() => moveTab(id, index - 1)}>
                      Move left
                    </ContextMenuItem>
                    <ContextMenuItem disabled={index === ids.length - 1} onSelect={() => moveTab(id, index + 1)}>
                      Move right
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={() => move(id, other, Infinity)}>Move to {SIDE_NAME[other]}</ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              )
            })}
            {drop && (
              <div
                aria-hidden
                // The line sits between two tabs, so it is placed by measurement.
                ref={place({ left: `${drop.left}px` })}
                className="pointer-events-none absolute inset-y-1 w-px -translate-x-1/2 bg-primary"
              />
            )}
          </div>
          <StripScrollBar listRef={listRef} ids={ids} />
        </div>
        <WorkbenchTabPicker side={side} open={pickerOpen} onOpenChange={onPickerOpenChange} />
      </div>
      <div className="flex shrink-0 items-center gap-px">
        {/* Only a docked right side: collapsing the main column hands its
            width to the panel after it. */}
        {side === 'right' && !overlay && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={maximized === side ? 'Restore' : 'Maximize'}
                aria-pressed={maximized === side}
                onClick={() => setMaximized(maximized === side ? null : side)}
              >
                {maximized === side ? <Minimize2Icon /> : <Maximize2Icon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent
              onEscapeKeyDown={() => {
                if (maximized === side) setMaximized(null)
              }}
            >
              {maximized === side ? 'Restore' : 'Maximize'}
              {maximized === side && <Kbd>Esc</Kbd>}
            </TooltipContent>
          </Tooltip>
        )}
        {actions}
      </div>
    </div>
  )
}

function WorkbenchTabPicker({
  side,
  open,
  onOpenChange,
}: {
  side: WorkbenchSide
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { views, layout, tabs, view, maximized, show, setMaximized } = useWorkbenchContext()
  const [query, setQuery] = React.useState('')
  const trimmed = query.trim().toLowerCase()
  const matches = (item: WorkbenchView) => !trimmed || item.label.toLowerCase().includes(trimmed)

  // An open tab is listed once, under Open tabs.
  const addable = layout[side]
    .filter((id) => !tabs[side].includes(id))
    .map((id) => views.find((candidate) => candidate.id === id))
    .filter((item): item is WorkbenchView => item !== undefined && matches(item))
  const openTabs = tabs[side]
    .map((id) => views.find((candidate) => candidate.id === id))
    .filter((item): item is WorkbenchView => item !== undefined && matches(item))

  const choose = (id: string) => {
    show(id)
    setQuery('')
    onOpenChange(false)
  }

  // Closing the picker hands focus back to +, which would open its tooltip
  // over whatever sits below. It stays quiet until the pointer leaves + or
  // focus does.
  const [tip, setTip] = React.useState(false)
  const quiet = React.useRef(false)
  const wasOpen = React.useRef(open)
  React.useEffect(() => {
    if (wasOpen.current && !open) quiet.current = true
    if (open) setTip(false)
    wasOpen.current = open
  }, [open])
  const wake = () => {
    quiet.current = false
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery('')
        onOpenChange(next)
      }}
    >
      <Tooltip open={tip} onOpenChange={(next) => setTip(next && !open && !quiet.current)}>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              data-tab-add=""
              aria-label="Open a view"
              className="shrink-0"
              onPointerLeave={wake}
              onBlur={wake}
            >
              <PlusIcon />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent
          onEscapeKeyDown={() => {
            if (maximized === side) setMaximized(null)
          }}
        >
          Open a view
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        data-slot="workbench-tab-picker"
        align="start"
        collisionPadding={8}
        className="w-64 gap-0 p-0"
      >
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search tabs"
          aria-label="Search tabs"
          className="h-9 w-full border-b bg-transparent px-3 text-small text-foreground outline-none placeholder:text-muted-foreground"
        />
        <div className="max-h-72 overflow-y-auto py-1">
          {addable.length === 0 && openTabs.length === 0 ? (
            <p className="px-3 py-4 text-small text-muted-foreground">No matching tabs</p>
          ) : (
            <>
              {addable.length > 0 && (
                <div role="group" aria-label="Add">
                  <div className="px-3 py-1 font-mono text-pixel-label text-muted-foreground">Add</div>
                  {addable.map((item) => (
                    <button
                      key={`add-${item.id}`}
                      type="button"
                      data-view={item.id}
                      aria-label={badgedLabel(item)}
                      onClick={() => choose(item.id)}
                      className="flex h-8 w-full items-center gap-2 px-3 text-left text-small text-foreground hover:bg-sidebar-accent focus-visible:-outline-offset-1 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&>svg]:text-muted-foreground"
                    >
                      {item.icon}
                      <span className="flex-1 truncate">{item.label}</span>
                      <ViewBadge badge={item.badge} />
                      {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                    </button>
                  ))}
                </div>
              )}
              {openTabs.length > 0 && (
                <div role="group" aria-label="Open tabs" className={addable.length > 0 ? 'mt-1' : undefined}>
                  <div className="px-3 py-1 font-mono text-pixel-label text-muted-foreground">Open tabs</div>
                  {openTabs.map((item) => (
                    <button
                      key={`open-${item.id}`}
                      type="button"
                      data-open-view={item.id}
                      aria-label={badgedLabel(item)}
                      onClick={() => choose(item.id)}
                      className={cn(
                        "flex h-8 w-full items-center gap-2 px-3 text-left text-small text-foreground hover:bg-sidebar-accent focus-visible:-outline-offset-1 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&>svg]:text-muted-foreground",
                        item.id === view[side] && 'bg-sidebar-accent',
                      )}
                    >
                      {item.icon}
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.id === view[side] && (
                        <span className="font-mono text-pixel-label text-muted-foreground">open</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/**
 * A tabs side's body with no tab open: a quiet prompt that opens the tab
 * picker.
 */
function WorkbenchEmptyTabs({ onOpenPicker }: { onOpenPicker: () => void }) {
  return (
    <div
      data-slot="workbench-tabs-empty"
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <p className="text-small text-muted-foreground">No tabs open.</p>
      <Button variant="outline" size="sm" onClick={onOpenPicker}>
        <PlusIcon />
        Open a tab
      </Button>
    </div>
  )
}

function NoViews({ side }: { side: WorkbenchSide }) {
  return (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <MoveHorizontalIcon />
        </EmptyMedia>
        <EmptyTitle>No views</EmptyTitle>
        <EmptyDescription>Drag an icon onto the {side} rail to show it here.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export {
  useWorkbench,
  WorkbenchHandle,
  WorkbenchMain,
  WorkbenchPanel,
  WorkbenchProvider,
  WorkbenchRail,
  type WorkbenchLayout,
  type WorkbenchMode,
  type WorkbenchSide,
  type WorkbenchTabs,
  type WorkbenchView,
}
