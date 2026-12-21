import { statSync } from "node:fs"
import { isAbsolute } from "node:path"

/*
 * Who may ask the Desktop Bridge for what (adr/0002): only the Host's own
 * page, in a window's main frame at the Host's exact origin.
 */

/** What an ask through IPC says of where it came from. */
export type Asking = {
  readonly senderFrame: { readonly url: string } | null
  readonly sender: { readonly mainFrame: unknown }
}

/** Whether `url` is anywhere but `origin`. */
export function offOrigin(url: string, origin: string) {
  try {
    return new URL(url).origin !== origin
  } catch {
    return true
  }
}

/** Whether an ask comes from the Host's page at `origin`. */
export function fromHost({ senderFrame, sender }: Asking, origin: string) {
  return (
    senderFrame !== null &&
    senderFrame === sender.mainFrame &&
    !offOrigin(senderFrame.url, origin)
  )
}

/** The folder to show for an ask, if the Host asked and `path` is one. */
export function folderToShow(asking: Asking, origin: string, path: unknown) {
  if (!fromHost(asking, origin) || typeof path !== "string") return undefined
  if (!isAbsolute(path)) return undefined
  try {
    return statSync(path).isDirectory() ? path : undefined
  } catch {
    return undefined
  }
}
