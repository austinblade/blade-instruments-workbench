import type { ExtensionWebPart } from "@workbench/extension-api"

import { DESIGN_BOARD_EXTENSION_ID } from "./manifest.ts"

/** The board: not built yet. */
export const designBoardWebExtension: ExtensionWebPart = {
  id: DESIGN_BOARD_EXTENSION_ID,
  renderView() {
    return null
  },
}
