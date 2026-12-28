import type {
  BrowserPageState,
  ExtensionBrowserPage,
  ExtensionWebClient,
  ExtensionWebPart,
  ExtensionWebViewProps,
} from "@workbench/extension-api"
import { Globe } from "lucide-react"
import { useCallback, useEffect, useState, type ReactNode } from "react"

import { BROWSER_VIEW_ID, browserManifest, DOING } from "./manifest.ts"
import { pickedFiles } from "./picked.ts"
import { Place } from "./place.tsx"
import { Toolbar } from "./toolbar.tsx"

/** Where the Page is now, as Desktop says. */
function usePageState(page: ExtensionBrowserPage) {
  const [state, setState] = useState<BrowserPageState>()
  useEffect(() => page.watch(setState), [page])
  return state
}

const textOf = (payload: unknown) => {
  const text = (payload as { text?: unknown } | undefined)?.text
  return typeof text === "string" ? text : undefined
}

/** What the Agent is doing on the Page now, if anything. */
function useDoing(client: ExtensionWebClient) {
  const [doing, setDoing] = useState<string>()
  useEffect(() => {
    let heard = false
    const read = () =>
      void client.request(DOING).then(
        (now) => {
          if (!heard) setDoing(textOf(now))
        },
        () => {}
      )
    read()
    const stops = [
      client.subscribe((event, payload) => {
        if (event !== DOING) return
        heard = true
        setDoing(textOf(payload))
      }),
      client.onReconnect(() => {
        heard = false
        read()
      }),
    ]
    return () => stops.forEach((stop) => stop())
  }, [client])
  return doing
}

/** Picking an element into the Composer: the button's, or ⌘⇧C. */
function usePick(
  page: ExtensionBrowserPage,
  attach: ExtensionWebViewProps["attach"],
  ready: boolean
) {
  const [picking, setPicking] = useState(false)
  const pick = useCallback(async () => {
    setPicking(true)
    const picked = await page.pick().catch(() => undefined)
    setPicking(false)
    if (picked) attach(pickedFiles(picked))
  }, [page, attach])
  useEffect(() => {
    if (!ready) return
    const onKey = (event: KeyboardEvent) => {
      const { metaKey, ctrlKey, shiftKey, altKey, key } = event
      if (!(metaKey || ctrlKey) || !shiftKey || altKey) return
      if (key.toLowerCase() !== "c") return
      event.preventDefault()
      void pick()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [pick, ready])
  return { picking, pick: () => void pick() }
}

function Nothing({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <Globe aria-hidden className="size-4 text-graphite" />
      <p className="text-small font-medium text-ink">{title}</p>
      {children}
    </div>
  )
}

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : url)

const REASONS: Record<string, string> = {
  ERR_CONNECTION_REFUSED: "The connection was refused. Is its server running?",
  ERR_NAME_NOT_RESOLVED: "There is no site by that name.",
  ERR_INTERNET_DISCONNECTED: "You're offline.",
  ERR_BLOCKED_BY_CLIENT: "The Browser doesn't open that address.",
}

function BrowserView({
  page,
  client,
  attach,
  stopRun,
}: ExtensionWebViewProps & { readonly page: ExtensionBrowserPage }) {
  const state = usePageState(page)
  const doing = useDoing(client)
  const ready = !!state && !state.error
  const { picking, pick } = usePick(page, attach, ready)
  return (
    <div
      data-browser
      data-browser-url={state?.url}
      className="flex h-full min-h-0 flex-col bg-paper"
    >
      <Toolbar
        state={state}
        picking={picking}
        onOpen={page.open}
        onGo={page.go}
        onPick={pick}
      />
      {doing && (
        <div
          role="status"
          data-browser-doing
          className="flex shrink-0 items-center gap-2 border-b border-rule bg-paper-well py-1 pr-2 pl-4 text-xs"
        >
          <span aria-hidden className="ticker">
            <span />
            <span />
            <span />
          </span>
          <span className="text-ink">Agent</span>
          <span className="min-w-0 flex-1 truncate text-graphite">{doing}</span>
          <button
            type="button"
            onClick={() => void stopRun()}
            className="h-6 border border-rule bg-paper px-2 text-ink hover:bg-paper-well"
          >
            Stop
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1">
        {ready ? (
          <Place page={page} />
        ) : state ? (
          <Nothing title={`Can't reach ${hostOf(state.url)}`}>
            <p className="max-w-64 text-xs text-graphite">
              {REASONS[state.error!] ?? state.error}
            </p>
            <button
              type="button"
              onClick={() => page.go("reload")}
              className="h-6 border border-rule bg-paper px-2 text-xs text-ink hover:bg-paper-well"
            >
              Try again
            </button>
          </Nothing>
        ) : (
          <Nothing title="No page open">
            <p className="max-w-64 text-xs text-graphite">
              Type an address, or ask the Agent to open one.
            </p>
          </Nothing>
        )}
      </div>
    </div>
  )
}

export const browserWebExtension: ExtensionWebPart = {
  id: browserManifest.id,
  icon: <Globe aria-hidden className="size-4" />,
  renderView: (viewId, props) =>
    viewId === BROWSER_VIEW_ID && props.page ? (
      <BrowserView {...props} page={props.page} />
    ) : null,
}
