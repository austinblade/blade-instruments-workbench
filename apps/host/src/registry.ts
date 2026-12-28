import type { ExtensionHostPart } from "@workbench/extension-api"
import { createBrowserHost } from "@workbench/ext-browser"
import { createDesignBoardHost } from "@workbench/ext-design-board"
import { createViewerHost } from "@workbench/ext-viewer"

/**
 * The Host's Extension registry (adr/0009): the one file in `apps/host`
 * allowed to import Extensions.
 */
export function registeredExtensions(): ExtensionHostPart[] {
  return [createViewerHost(), createDesignBoardHost(), createBrowserHost()]
}
