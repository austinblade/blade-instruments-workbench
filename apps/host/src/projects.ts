import { stat } from "node:fs/promises"
import { isAbsolute, join, resolve } from "node:path"

/**
 * A Project's folder as a Client names it, as an absolute path on this
 * Host: `~` is the home the Host runs in. Refused unless it is a folder.
 */
export function projectResolver(home: string) {
  return async (path: string) => {
    const trimmed = path.trim()
    const expanded =
      trimmed === "~" || trimmed.startsWith("~/")
        ? join(home, trimmed.slice(1))
        : trimmed
    if (!isAbsolute(expanded))
      throw new Error(
        `A Project is a folder's full path, or one under ~: ${path}`
      )
    const folder = resolve(expanded)
    const found = await stat(folder).catch(() => undefined)
    if (!found?.isDirectory()) throw new Error(`There is no folder at ${path}`)
    return folder
  }
}
