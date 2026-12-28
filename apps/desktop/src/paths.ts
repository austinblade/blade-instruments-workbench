import { join } from "node:path"
import { fileURLToPath } from "node:url"

/*
 * Where Desktop finds what it runs. From source, beside this file in the
 * checkout. Packaged (scripts/package.ts), the main process and its preload
 * are one bundle in the app, and the Host and the built Workbench are
 * resources beside it, with the pinned nono its Agents run under
 * (adr/0017), so the app runs from wherever it is installed.
 */

export type DesktopPaths = {
  /** The Desktop Bridge's preload. */
  preload: string
  /** The Host's entry point, run on Electron's binary as Node. */
  hostEntry: string
  /** The built Workbench the Host serves; the Host's own default if unset. */
  webDir?: string
  /** The pinned nono; from source, the Host finds the one `pnpm nono` fetched. */
  nono?: string
}

export function desktopPaths(
  packaged: boolean,
  resources: string = process.resourcesPath,
  env: Record<string, string | undefined> = process.env
): DesktopPaths {
  // Bundled, this module is main.mjs, and the preload is copied beside it.
  const preload = fileURLToPath(new URL("./preload.cjs", import.meta.url))
  if (!packaged)
    return {
      preload,
      hostEntry:
        env.WORKBENCH_HOST_ENTRY ??
        fileURLToPath(new URL("../../host/src/main.ts", import.meta.url)),
    }
  return {
    preload,
    hostEntry: env.WORKBENCH_HOST_ENTRY ?? join(resources, "host", "main.mjs"),
    webDir: join(resources, "web"),
    nono: join(resources, "nono", "nono"),
  }
}
