import { useLocation, useRouter } from "@tanstack/react-router"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

import {
  useWorkbench,
  type WorkbenchSide,
  type WorkbenchTabs,
  type WorkbenchView,
} from "@/components/ui/workbench"

import {
  canvasStateFor,
  loadCanvasStates,
  saveCanvasStates,
  withTab,
  type DocumentCanvasState,
} from "./canvas-storage"

/** A View a Document or Extension offers to the Canvas. */
export type CanvasView = {
  readonly id: string
  readonly label: string
  readonly icon: ReactNode
  readonly badge?: number | boolean
  readonly badgeLabel?: string
  readonly shortcut?: string
  readonly content: ReactNode
  /** Asked as its Tab closes. False, and the Tab stays. */
  readonly close?: () => boolean
}

type CanvasRegistryValue = {
  readonly views: readonly CanvasView[]
  readonly register: (view: CanvasView) => void
  readonly unregister: (id: string) => void
}

const CanvasRegistryContext = createContext<CanvasRegistryValue | null>(null)

/**
 * Holds the Canvas Views offered by the active Document (or by an outer
 * provider, such as `@web` test fixtures). Descendants register Views with
 * `useCanvasView`.
 */
export function CanvasRegistryProvider({
  views: provided,
  children,
}: {
  readonly views?: readonly CanvasView[]
  readonly children: ReactNode
}) {
  const [registered, setRegistered] = useState<readonly CanvasView[]>([])

  const register = useCallback((view: CanvasView) => {
    setRegistered((prev) => {
      const idx = prev.findIndex((v) => v.id === view.id)
      if (idx === -1) return [...prev, view]
      if (prev[idx] === view) return prev
      const next = [...prev]
      next[idx] = view
      return next
    })
  }, [])

  const unregister = useCallback((id: string) => {
    setRegistered((prev) => prev.filter((v) => v.id !== id))
  }, [])

  const views = useMemo(
    () => (provided !== undefined ? provided : registered),
    [provided, registered]
  )

  const value = useMemo(
    () => ({ views, register, unregister }),
    [views, register, unregister]
  )

  return (
    <CanvasRegistryContext.Provider value={value}>
      {children}
    </CanvasRegistryContext.Provider>
  )
}

export function useOptionalCanvasRegistry() {
  return useContext(CanvasRegistryContext)
}

/**
 * Offer a View to the Canvas while the calling component is mounted. Pass
 * `null` to withhold it.
 */
export function useCanvasView(view: CanvasView | null) {
  const registry = useContext(CanvasRegistryContext)
  const register = registry?.register
  const unregister = registry?.unregister
  const id = view?.id
  useEffect(() => {
    if (!register || !view) return
    register(view)
  }, [register, view])
  useEffect(() => {
    if (!unregister || !id) return
    return () => unregister(id)
  }, [unregister, id])
}

/**
 * Shows the Canvas View a link asked for (its history state's `canvas`)
 * once the Document it opened offers it, then forgets the ask, so a reload
 * or Back doesn't show it again.
 */
export function ShowAskedView() {
  const asked = useLocation({ select: (l) => l.state.canvas })
  const views = useOptionalCanvasRegistry()?.views
  const offered = !!asked && !!views?.some((v) => v.id === asked)
  const { show, view, open } = useWorkbench()
  const { history } = useRouter()
  const shown = view.right === asked && open.right
  useEffect(() => {
    if (!asked || !offered) return
    if (!shown) return show(asked)
    const { location } = history
    history.replace(location.href, { ...location.state, canvas: undefined })
  }, [asked, offered, shown, show, history])
  return null
}

export type CanvasTabs = {
  /** Every open Tab's View, even one not offered right now. */
  readonly ids: readonly string[]
  /**
   * Open a Tab for a View before it is offered, and show it: at the end, or
   * in the place of `instead`.
   */
  readonly open: (id: string, instead?: string) => void
}

export const CanvasTabsContext = createContext<CanvasTabs>({
  ids: [],
  open: () => {},
})

/** The Canvas Tabs the active Document remembers. */
export const useCanvasTabs = () => useContext(CanvasTabsContext)

/** Control the right-side Canvas from inside the Workbench. */
export function useCanvas() {
  const wb = useWorkbench()
  return {
    open: wb.open.right,
    hasViews: !wb.hidden.right,
    tabs: wb.tabs.right,
    activeTab: wb.view.right || undefined,
    maximized: wb.maximized === "right",
    setOpen: (next: boolean) => wb.setOpen("right", next),
    toggle: () => wb.toggle("right"),
    show: (id: string) => wb.show(id),
    closeTab: (id: string) => wb.closeTab(id),
    setMaximized: (next: boolean) => wb.setMaximized(next ? "right" : null),
  }
}

export function toWorkbenchViews(
  views: readonly CanvasView[]
): WorkbenchView[] {
  return views.map((v) => ({
    id: v.id,
    label: v.label,
    icon: v.icon,
    badge: v.badge,
    badgeLabel: v.badgeLabel,
    shortcut: v.shortcut,
    defaultSide: "right",
    content: v.content,
  }))
}

/**
 * Per-Document Canvas state (open/closed, open Tabs, active Tab) persisted
 * in `localStorage`, keyed by the active Document's path.
 */
export function useDocumentCanvasState(documentKey: string) {
  const [states, setStates] = useState<Record<string, DocumentCanvasState>>(
    () => loadCanvasStates()
  )
  const current = canvasStateFor(states, documentKey)

  const update = useCallback(
    (updater: (prev: DocumentCanvasState) => DocumentCanvasState) => {
      setStates((prev) => {
        const nextForDoc = updater(canvasStateFor(prev, documentKey))
        const next = { ...prev, [documentKey]: nextForDoc }
        saveCanvasStates(next)
        return next
      })
    },
    [documentKey]
  )

  const onOpenChange = useCallback(
    (side: WorkbenchSide, open: boolean) => {
      if (side !== "right") return
      update((prev) => ({ ...prev, open }))
    },
    [update]
  )

  const onTabsChange = useCallback(
    (side: WorkbenchSide, tabs: WorkbenchTabs) => {
      if (side !== "right") return
      update((prev) => ({ ...prev, tabs }))
    },
    [update]
  )

  const openTab = useCallback(
    (id: string, instead?: string) =>
      update((prev) => ({ ...prev, tabs: withTab(prev.tabs, id, instead) })),
    [update]
  )

  return {
    open: current.open,
    tabs: current.tabs,
    onOpenChange,
    onTabsChange,
    openTab,
  }
}
