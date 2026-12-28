/*
 * The Design Board's Web Part (adr/0009, adr/0014): the "Design" Canvas
 * View. With a Current Design it is the board (board.tsx); without one it
 * is the Project's library (library.tsx).
 */

import { Play } from "lucide-react"
import type { ReactNode } from "react"
import type {
  ExtensionWebPart,
  ExtensionWebViewProps,
} from "@workbench/extension-api"

import { DesignBoard } from "./board.tsx"
import { Library } from "./library.tsx"
import { useDesignBoard, type LiveDesign } from "./live.ts"
import { DESIGN_BOARD_EXTENSION_ID, DESIGN_BOARD_VIEW_ID } from "./manifest.ts"
import { DesignMenu } from "./menu.tsx"
import { IconButton } from "./ui.tsx"

function Header({ children }: { readonly children?: ReactNode }) {
  return (
    <header className="flex h-8 shrink-0 items-center gap-3 border-b border-rule bg-paper px-3">
      <h2 className="text-small font-medium text-ink">Design</h2>
      {children}
    </header>
  )
}

function ErrorStrip({ live }: { readonly live: LiveDesign }) {
  if (!live.error) return null
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-2 border-b border-rule bg-paper px-3 py-1 text-xs text-vermilion"
    >
      <span className="min-w-0">{live.error}</span>
      <button
        type="button"
        className="shrink-0 text-ink underline"
        onClick={live.dismiss}
      >
        Dismiss
      </button>
    </div>
  )
}

function DesignBoardView(props: ExtensionWebViewProps) {
  const live = useDesignBoard(props)
  const { current } = live
  if (current === undefined)
    return (
      <div className="flex h-full flex-col bg-paper" data-design-loading>
        <Header />
        <ErrorStrip live={live} />
      </div>
    )
  if (current === null)
    return (
      <div className="flex h-full min-h-0 flex-col bg-paper">
        <Header />
        <ErrorStrip live={live} />
        <div className="min-h-0 flex-1">
          <Library
            client={props.client}
            project={props.project}
            onOpen={(design) => void live.open(design)}
            onCreate={() => void live.create()}
          />
        </div>
      </div>
    )
  const name = live.snapshot?.record.name ?? ""
  return (
    <DesignBoard
      key={current}
      live={{ ...live, current }}
      props={props}
      header={({ present, disabled, pastName }) => (
        <>
          <Header>
            {pastName !== undefined ? (
              <span className="truncate text-small text-ink">{pastName}</span>
            ) : (
              live.snapshot && (
                <DesignMenu
                  client={props.client}
                  design={current}
                  name={name}
                  actions={{
                    rename: (next) => live.edit([{ op: "rename", name: next }]),
                    duplicate: () => void live.duplicate(current),
                    remove: () => void live.remove(current),
                    create: () => void live.create(),
                    open: (design) => void live.open(design),
                  }}
                />
              )
            )}
            <IconButton
              label="Present"
              className="ml-auto"
              disabled={disabled}
              onClick={present}
            >
              <Play />
            </IconButton>
          </Header>
          <ErrorStrip live={live} />
        </>
      )}
    />
  )
}

export const designBoardWebExtension: ExtensionWebPart = {
  id: DESIGN_BOARD_EXTENSION_ID,
  renderView(viewId, props) {
    if (viewId !== DESIGN_BOARD_VIEW_ID) return null
    return <DesignBoardView {...props} />
  },
}
