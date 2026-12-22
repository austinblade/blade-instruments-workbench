import type {
  ExtensionManifest,
  ExtensionWebPart,
} from "@workbench/extension-api"
import { viewerManifest } from "@workbench/ext-viewer/manifest"
import { viewerWebExtension } from "@workbench/ext-viewer/web"

/** The Web Part and manifest of each Extension compiled into the Workbench. */
export const webExtensions: readonly {
  manifest: ExtensionManifest
  web: ExtensionWebPart
}[] = [{ manifest: viewerManifest, web: viewerWebExtension }]
