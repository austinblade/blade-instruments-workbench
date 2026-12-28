import type {
  ExtensionManifest,
  ExtensionWebPart,
} from "@workbench/extension-api"
import { browserManifest } from "@workbench/ext-browser/manifest"
import { browserWebExtension } from "@workbench/ext-browser/web"
import { designBoardManifest } from "@workbench/ext-design-board/manifest"
import { designBoardWebExtension } from "@workbench/ext-design-board/web"
import { viewerManifest } from "@workbench/ext-viewer/manifest"
import { viewerWebExtension } from "@workbench/ext-viewer/web"

/** The Web Part and manifest of each Extension compiled into the Workbench. */
export const webExtensions: readonly {
  manifest: ExtensionManifest
  web: ExtensionWebPart
}[] = [
  { manifest: viewerManifest, web: viewerWebExtension },
  { manifest: designBoardManifest, web: designBoardWebExtension },
  { manifest: browserManifest, web: browserWebExtension },
]
