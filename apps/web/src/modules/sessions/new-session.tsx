import { useLocation, useNavigate } from "@tanstack/react-router"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { useSessions } from "@/modules/connection"

import { DeleteProvider } from "./delete-dialog"

export type NewSessionOptions = {
  /** Open the folder browser on arrival. */
  browse?: boolean
}

type Requested = {
  count: number
  project: string | undefined
  browseCount: number
}

type Context = {
  start: (project?: string, options?: NewSessionOptions) => void
  requested: Requested
}

const NewSessionContext = createContext<Context>({
  start: () => {},
  requested: { count: 0, project: undefined, browseCount: 0 },
})

/**
 * Navigates to the New Session front door, from anywhere in the Workbench:
 * prefilled with `project`, or the open Session's Project when omitted.
 */
export const useNewSession = () => useContext(NewSessionContext).start

/** The last Project (and browse request) asked for by `useNewSession`. */
export const useRequestedSession = () => useContext(NewSessionContext).requested

/**
 * Routes ⌘N and `useNewSession` to the front door on `/`, and holds the
 * Rail's delete question, which outlives the Rail (delete-dialog.tsx).
 */
export function NewSessionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const sessions = useSessions()
  const [requested, setRequested] = useState<Requested>({
    count: 0,
    project: undefined,
    browseCount: 0,
  })

  const activeProjectRef = useRef<string | undefined>(undefined)
  const match = /^\/sessions\/([^/]+)$/.exec(location.pathname)
  activeProjectRef.current = match
    ? sessions.find((s) => s.id === decodeURIComponent(match[1]!))?.project
    : undefined

  const start = useCallback(
    (project?: string, options?: NewSessionOptions) => {
      const target = project ?? activeProjectRef.current
      setRequested((prev) => ({
        count: prev.count + 1,
        project: target,
        browseCount: options?.browse ? prev.browseCount + 1 : prev.browseCount,
      }))
      void navigate({ to: "/" })
    },
    [navigate]
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "n") {
        event.preventDefault()
        start()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [start])

  return (
    <NewSessionContext.Provider value={{ start, requested }}>
      <DeleteProvider>{children}</DeleteProvider>
    </NewSessionContext.Provider>
  )
}
