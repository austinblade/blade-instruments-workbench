import type { ElectronApplication } from "playwright"

/*
 * The Browser's Pages in Desktop's main process, as a `@desktop` Scenario
 * looks at them: a Page is a native view, so no window's DOM has it.
 */

/** Each Page Desktop has: its title and address, and if it is on screen. */
export const pagesIn = (desktop: ElectronApplication) =>
  desktop.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.contentView.children.flatMap((child) => {
      const view = child as Electron.WebContentsView
      if (!view.webContents?.session.storagePath?.includes("workbench-browser"))
        return []
      return {
        title: view.webContents.getTitle(),
        url: view.webContents.getURL(),
        shown: view.getVisible(),
        bounds: view.getBounds(),
      }
    })
  )

/** Run `script` in the Page titled `title`, as its own script would. */
export const runIn = <T>(
  desktop: ElectronApplication,
  title: string,
  script: string
) =>
  desktop.evaluate(
    async ({ webContents }, { title, script }) => {
      const page = webContents
        .getAllWebContents()
        .find((contents) => contents.getTitle() === title)
      if (!page) throw new Error(`No Page is titled "${title}"`)
      return page.executeJavaScript(script)
    },
    { title, script }
  ) as Promise<T>

/** Click a point of the Page titled `title`, as a person does. */
export const clickIn = (
  desktop: ElectronApplication,
  title: string,
  at: { x: number; y: number }
) =>
  desktop.evaluate(
    ({ webContents }, { title, at }) => {
      const page = webContents
        .getAllWebContents()
        .find((contents) => contents.getTitle() === title)!
      const left = { ...at, button: "left", clickCount: 1 } as const
      page.sendInputEvent({ type: "mouseMove", ...at })
      page.sendInputEvent({ type: "mouseDown", ...left })
      page.sendInputEvent({ type: "mouseUp", ...left })
    },
    { title, at }
  )
