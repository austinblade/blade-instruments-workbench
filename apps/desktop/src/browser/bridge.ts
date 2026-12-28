import { ipcMain, type IpcMainInvokeEvent } from "electron"

import type { PageBounds } from "@workbench/desktop-bridge"

import { fromHost } from "../bridge-asks.ts"
import type { Pages } from "./pages.ts"

const GOES = ["back", "forward", "reload"] as const

/**
 * Lend the Workbench the Browser through the Desktop Bridge (adr/0002):
 * only to the Host's page at `origin`. A page that watches a Session's
 * Page hears it on `bridge:page` until it stops, or loads again.
 */
export function lendPages(origin: string, pages: Pages) {
  const stops = new Map<string, () => void>()
  const handle = (
    ability: string,
    run: (event: IpcMainInvokeEvent, id: string, asked: unknown) => unknown
  ) =>
    ipcMain.handle(`bridge:page-${ability}`, (event, id, asked) => {
      if (fromHost(event, origin) && typeof id === "string")
        return run(event, id, asked)
    })
  handle("show", (_event, id, bounds) => {
    if (bounds && typeof bounds === "object")
      pages.show(id, bounds as PageBounds)
  })
  handle("hide", (_event, id) => pages.hide(id))
  handle("open", (_event, id, url) => {
    if (typeof url === "string") pages.open(id, url)
  })
  handle("go", (_event, id, to) => {
    const known = GOES.find((go) => go === to)
    if (known) pages.go(id, known)
  })
  handle("pick", (_event, id) => pages.pick(id))
  handle("watch", ({ sender }, id) => {
    stops.get(id)?.()
    const stop = pages.watch(id, (state) => {
      if (!sender.isDestroyed()) sender.send("bridge:page", id, state)
    })
    stops.set(id, stop)
  })
  handle("unwatch", (_event, id) => {
    stops.get(id)?.()
    stops.delete(id)
  })
}
