/*
 * The Session's Current Design, live: which Design the Session has open,
 * that Design as the Host Part answers it, and the person's changes sent
 * back as steps of its History (protocol.ts).
 *
 * The reducer is the Host Part's own (reduce.ts), so a change shows at
 * once and the Host's snapshot then replaces it. A snapshot is taken only
 * when it is newer than the one drawn, so a slow read never lands over a
 * later change.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  ExtensionWebClient,
  ExtensionWebViewProps,
} from "@workbench/extension-api"

import type { DesignOp } from "./design.ts"
import { describeOps } from "./describe.ts"
import type {
  DesignEvents,
  DesignRequestAction,
  DesignRequests,
  DesignSnapshot,
  DesignViewOpen,
} from "./protocol.ts"
import { applyDesignOp } from "./reduce.ts"

/** One request to the Host Part, typed by protocol.ts. */
export function ask<A extends DesignRequestAction>(
  client: ExtensionWebClient,
  action: A,
  payload: DesignRequests[A]["payload"]
): Promise<DesignRequests[A]["result"]> {
  return client.request<DesignRequests[A]["result"]>(action, payload)
}

export const messageOf = (error: unknown) =>
  (error instanceof Error && error.message) || "The Host refused that."

type Shown = { design: string; snapshot: DesignSnapshot }

export type LiveDesign = {
  /** The Design Folder, once the Host has said. */
  folder: string | undefined
  /** The Current Design's id; null for none (the library), undefined while asking. */
  current: string | null | undefined
  snapshot: DesignSnapshot | undefined
  error: string | undefined
  dismiss: () => void
  edit: (ops: DesignOp[]) => void
  step: (direction: "undo" | "redo") => void
  restore: (step: string) => Promise<"restored" | "gone">
  open: (design: string | null) => Promise<void>
  create: () => Promise<void>
  duplicate: (design: string) => Promise<void>
  remove: (design: string) => Promise<void>
}

/** Follow the Session's Current Design: `state`, view opens, `current_changed`. */
function useCurrent(
  client: ExtensionWebClient,
  opens: ExtensionWebViewProps["opens"],
  setError: (error: string) => void
) {
  const [folder, setFolder] = useState<string>()
  const [current, setCurrent] = useState<string | null>()
  const [generation, setGeneration] = useState(0)
  useEffect(() => {
    let live = true
    const load = () =>
      ask(client, "state", {}).then(
        (state) => {
          if (!live) return
          setFolder(state.folder)
          setCurrent(state.current)
        },
        (error) => live && setError(messageOf(error))
      )
    void load()
    const stop = client.onReconnect(() => {
      void load()
      setGeneration((n) => n + 1)
    })
    return () => {
      live = false
      stop()
    }
  }, [client, setError])

  const latest = opens.at(-1)
  const seen = useRef(latest?.seq ?? 0)
  useEffect(() => {
    if (!latest || latest.seq <= seen.current) return
    seen.current = latest.seq
    const design = (latest.payload as DesignViewOpen | undefined)?.design
    if (typeof design === "string") setCurrent(design)
  }, [latest])

  useEffect(
    () =>
      client.subscribe((event, payload) => {
        if (event === "current_changed")
          setCurrent((payload as DesignEvents["current_changed"]).design)
      }),
    [client]
  )
  return { folder, current, setCurrent, generation }
}

/** The Design `current` as the Host has it: read, watched, re-read when it changes. */
function useSnapshot(
  client: ExtensionWebClient,
  current: string | null | undefined,
  generation: number,
  setError: (error: string) => void
) {
  const [shown, setShown] = useState<Shown>()
  const ref = useRef<Shown | undefined>(undefined)
  const put = useCallback((next: Shown | undefined) => {
    ref.current = next
    setShown(next)
  }, [])
  /** Take `snapshot` if it is newer than what is drawn, or `force`. */
  const accept = useCallback(
    (design: string, snapshot: DesignSnapshot, force = false) => {
      const now = ref.current
      if (force || now?.design !== design) return put({ design, snapshot })
      if (snapshot.revision > now.snapshot.revision) put({ design, snapshot })
    },
    [put]
  )
  const reread = useCallback(
    (design: string, force = false) =>
      ask(client, "read", { design }).then(
        (snapshot) => accept(design, snapshot, force),
        (error) => setError(messageOf(error))
      ),
    [accept, client, setError]
  )

  useEffect(() => {
    if (!current) return
    void ask(client, "watch", { design: current }).catch(() => {})
    void reread(current, true)
    return () =>
      void ask(client, "unwatch", { design: current }).catch(() => {})
  }, [client, current, generation, reread])

  useEffect(
    () =>
      client.subscribe((event, payload) => {
        if (event !== "design_changed") return
        const { design, revision } = payload as DesignEvents["design_changed"]
        const now = ref.current
        if (now?.design === design && revision > now.snapshot.revision)
          void reread(design)
      }),
    [client, reread]
  )
  const snapshot =
    current && shown?.design === current ? shown.snapshot : undefined
  return { snapshot, ref, put, accept, reread }
}

export function useDesignBoard({
  client,
  opens,
}: Pick<ExtensionWebViewProps, "client" | "opens">): LiveDesign {
  const [error, setError] = useState<string>()
  const { folder, current, setCurrent, generation } = useCurrent(
    client,
    opens,
    setError
  )
  const { snapshot, ref, put, accept, reread } = useSnapshot(
    client,
    current,
    generation,
    setError
  )

  /** A request about the drawn Design whose answer is its next snapshot. */
  const settle = useCallback(
    (design: string, request: Promise<DesignSnapshot>) =>
      request.then(
        (next) => accept(design, next),
        (reason) => {
          setError(messageOf(reason))
          void reread(design, true)
        }
      ),
    [accept, reread]
  )

  const edit = useCallback(
    (ops: DesignOp[]) => {
      const now = ref.current
      if (!now || !ops.length) return
      try {
        const record = ops.reduce(applyDesignOp, now.snapshot.record)
        const undo = describeOps(now.snapshot.record, ops)
        put({
          design: now.design,
          snapshot: { ...now.snapshot, record, undo, redo: undefined },
        })
      } catch (reason) {
        return setError(messageOf(reason))
      }
      void settle(now.design, ask(client, "ops", { design: now.design, ops }))
    },
    [client, put, ref, settle]
  )

  const step = useCallback(
    (direction: "undo" | "redo") => {
      const now = ref.current
      if (!now?.snapshot[direction]) return
      void settle(now.design, ask(client, direction, { design: now.design }))
    },
    [client, ref, settle]
  )

  const restore = useCallback(
    async (stepId: string) => {
      const design = ref.current?.design
      if (!design) return "gone" as const
      const result = await ask(client, "restore", { design, step: stepId })
      if ("refused" in result) return "gone" as const
      accept(design, result)
      return "restored" as const
    },
    [accept, client, ref]
  )

  const guard = useCallback(async (run: () => Promise<void>) => {
    try {
      await run()
    } catch (reason) {
      setError(messageOf(reason))
    }
  }, [])
  const open = (design: string | null) =>
    guard(async () => {
      await ask(client, "open", { design })
      setCurrent(design)
    })
  const create = () =>
    guard(async () => setCurrent((await ask(client, "create", {})).design))
  const duplicate = (design: string) =>
    guard(async () =>
      setCurrent(
        (await ask(client, "duplicate", { design, open: true })).design
      )
    )
  const remove = (design: string) =>
    guard(async () => {
      await ask(client, "delete", { design })
      setCurrent(null)
    })

  return {
    folder,
    current,
    snapshot,
    error,
    dismiss: () => setError(undefined),
    edit,
    step,
    restore,
    open,
    create,
    duplicate,
    remove,
  }
}
