import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import { FileTextIcon } from "lucide-react"
import { useSyncExternalStore, type ReactNode } from "react"

import { CanvasRegistryProvider, type CanvasView } from "@/modules/workbench"
import { Route as AppRoute } from "@/routes/_app"
import { Route as IndexRoute } from "@/routes/_app/index"
import { Route as SessionRoute } from "@/routes/_app/sessions.$id"

/** In-memory router for `@web` Scenarios, using the real Workbench routes. */
export function createTestApp(path: string) {
  const root = createRootRoute()
  const layout = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: AppRoute.options.component,
  })
  const routeTree = root.addChildren([
    layout.addChildren([
      createRoute({
        getParentRoute: () => layout,
        path: "/",
        component: IndexRoute.options.component,
      }),
      createRoute({
        getParentRoute: () => layout,
        path: "/sessions/$id",
        component: SessionRoute.options.component,
      }),
    ]),
  ])
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
}

/** Reactive fixture store backing `@web` Canvas Scenarios. */
export class CanvasFixtureStore {
  private views: readonly CanvasView[] | undefined = undefined
  private readonly listeners = new Set<() => void>()

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly snapshot = () => this.views

  set(names: readonly string[]) {
    this.views = names.map((name) => ({
      id: name.toLowerCase(),
      label: name,
      icon: <FileTextIcon />,
      content: <div data-canvas-fixture={name}>{name}</div>,
    }))
    for (const listener of this.listeners) listener()
  }
}

export function FixtureCanvas({
  store,
  children,
}: {
  store: CanvasFixtureStore
  children: ReactNode
}) {
  const views = useSyncExternalStore(store.subscribe, store.snapshot)
  return (
    <CanvasRegistryProvider views={views}>{children}</CanvasRegistryProvider>
  )
}
