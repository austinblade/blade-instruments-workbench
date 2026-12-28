/*
 * The Project's Designs: the library the board shows a Session with no
 * Current Design, each card drawn by its first Artboard, the last edited
 * first. Opening one makes it the Session's Current Design.
 */

import { Plus } from "lucide-react"
import { useEffect, useState } from "react"
import type { ExtensionWebClient } from "@workbench/extension-api"

import type { DesignSummary } from "./design.ts"
import { Frame } from "./frame.tsx"
import { ask, messageOf } from "./live.ts"
import { ago, frameTweaks } from "./prompts.ts"
import { BUTTON } from "./ui.tsx"

/** How a Design's cover is drawn in the library: 240 by 144. */
const COVER = { width: 240, height: 144 }

/** The Project's Designs, asked again whenever `key` changes. */
export function useLibrary(client: ExtensionWebClient, key: unknown) {
  const [library, setLibrary] = useState<{
    folder: string
    designs: DesignSummary[]
  }>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    let live = true
    ask(client, "library", {}).then(
      (result) => live && setLibrary(result),
      (reason) => live && setError(messageOf(reason))
    )
    return () => {
      live = false
    }
  }, [client, key])
  return { library, error }
}

export function Library({
  client,
  project,
  onOpen,
  onCreate,
}: {
  readonly client: ExtensionWebClient
  readonly project: string
  readonly onOpen: (design: string) => void
  readonly onCreate: () => void
}) {
  const { library, error } = useLibrary(client, project)
  const designs = library?.designs
  const folder = library
    ? `${project.replace(/\/$/, "")}/${library.folder}`
    : ""
  return (
    <div className="h-full overflow-auto bg-paper p-4" data-design-library>
      <div className="mb-4 flex items-center gap-2">
        <h2 className="text-small font-medium text-ink">Designs</h2>
        <span
          className="min-w-0 truncate font-mono text-xs text-graphite"
          title={folder}
        >
          {folder}
        </span>
        <button
          type="button"
          className={`${BUTTON} ml-auto`}
          onClick={onCreate}
        >
          <Plus aria-hidden />
          New design
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-vermilion">
          {error}
        </p>
      )}
      {designs?.length === 0 && (
        <p className="text-small text-graphite">
          No Designs yet. Ask the Agent to design a screen, or start a new one.
        </p>
      )}
      <ul className="flex flex-wrap gap-4" aria-label="Designs">
        {designs?.map((design) => (
          <li key={design.id} data-design-card={design.name}>
            <button
              type="button"
              className="flex flex-col gap-1 p-1 text-left hover:bg-paper-well"
              aria-label={`Open ${design.name}`}
              onClick={() => onOpen(design.id)}
            >
              <Cover design={design} />
              <span className="w-60 truncate text-small font-medium text-ink">
                {design.name}
              </span>
              <span className="text-xs text-graphite">
                {design.artboards} artboard{design.artboards === 1 ? "" : "s"} ·{" "}
                {ago(design.updatedAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A Design's first Artboard, drawn small: its page at its viewport, scaled. */
function Cover({ design }: { readonly design: DesignSummary }) {
  const { cover } = design
  return (
    <span
      className="relative block overflow-hidden border border-rule bg-paper"
      style={COVER}
    >
      {cover && (
        <Frame
          artboard={cover}
          tweaks={frameTweaks(cover)}
          mode="interact"
          interactive={false}
          className="absolute top-0 left-0 origin-top-left border-0 bg-paper"
          style={{
            width: cover.width,
            height: cover.height,
            transform: `scale(${COVER.width / cover.width})`,
          }}
        />
      )}
    </span>
  )
}
