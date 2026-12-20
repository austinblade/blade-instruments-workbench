import type {
  Conversation,
  ModelProvider,
  ResultOf,
  SessionSummary,
  SignIn,
} from "@workbench/host-api"
import type { Attachment, HostClient, LinkStatus } from "@workbench/host-client"
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"

import { clientOfThisHost } from "./pairing"

const HostContext = createContext<HostClient | null>(null)

let pageClient: HostClient | undefined

/**
 * The Host this Workbench is a Client of. A `client` given here wins; one
 * given further out (a test's) comes next; else the Host that served the
 * page, connected once.
 */
export function HostProvider({
  client,
  children,
}: {
  client?: HostClient
  children: ReactNode
}) {
  const outer = useContext(HostContext)
  const chosen = client ?? outer ?? (pageClient ??= clientOfThisHost())
  return <HostContext.Provider value={chosen}>{children}</HostContext.Provider>
}

export function useHost() {
  const client = useContext(HostContext)
  if (!client) throw new Error("useHost is for inside a HostProvider")
  return client
}

/** Whether the Host is reachable now. */
export function useLinkStatus(): LinkStatus {
  const client = useHost()
  return useSyncExternalStore(
    (change) => client.subscribe(change),
    () => client.status
  )
}

/** Every Session on the Host, kept up to date. */
export function useSessions(): SessionSummary[] {
  const client = useHost()
  return useSyncExternalStore(
    (change) => client.subscribe(change),
    () => client.sessions
  )
}

/**
 * Every Model Provider, and which the Host is signed in to; undefined until
 * the Host has said.
 */
export function useProviders(): ModelProvider[] | undefined {
  const client = useHost()
  return useSyncExternalStore(
    (change) => client.subscribe(change),
    () => client.providers
  )
}

/** The Models there are to choose from, and the Default Model. */
export type ModelCatalog = ResultOf<"list_models">

/**
 * The Models there are to choose, asked again whenever an Account comes or
 * goes and when `refresh` is called; undefined until the Host has said.
 */
export function useModels() {
  const client = useHost()
  const providers = useProviders()
  const [catalog, setCatalog] = useState<ModelCatalog>()
  const [asked, ask] = useState(0)
  useEffect(() => {
    let live = true
    client.listModels().then(
      (listed) => live && setCatalog(listed),
      () => {}
    )
    return () => {
      live = false
    }
  }, [client, providers, asked])
  return { catalog, refresh: () => ask((n) => n + 1) }
}

/** A Sign-in this Client started, as of its latest step. */
export function useSignIn(signInId: string | undefined): SignIn | undefined {
  const client = useHost()
  return useSyncExternalStore(
    (change) => client.subscribe(change),
    () => (signInId ? client.signIns[signInId] : undefined)
  )
}

/**
 * A Session's Conversation, attached while the component is mounted and
 * detached after. Undefined until it has caught up.
 */
export function useConversation(sessionId: string): Conversation | undefined {
  const client = useHost()
  const [attachment, setAttachment] = useState<Attachment>()
  const [, redraw] = useState(0)
  useEffect(() => {
    let live = true
    let held: Attachment | undefined
    let unsubscribe = () => {}
    client.attach(sessionId).then(
      (attached) => {
        held = attached
        if (!live) return void attached.detach().catch(() => {})
        unsubscribe = attached.subscribe(() => redraw((n) => n + 1))
        setAttachment(attached)
      },
      () => {}
    )
    return () => {
      live = false
      unsubscribe()
      held?.detach().catch(() => {})
      setAttachment(undefined)
    }
  }, [client, sessionId])
  return attachment?.sessionId === sessionId
    ? attachment.conversation
    : undefined
}
