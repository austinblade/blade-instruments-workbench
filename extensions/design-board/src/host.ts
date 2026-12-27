/*
 * The Design Board's Host Part (adr/0009, adr/0014): the Agent's `design`
 * tool, the board's requests (protocol.ts), and the events that keep every
 * board showing a Design up to date, whoever changed it.
 */

import type {
  ExtensionHostContext,
  ExtensionHostPart,
  ExtensionRequestContext,
} from "@workbench/extension-api"

import { describeOps } from "./describe.ts"
import { DesignRefusal, UNTITLED, type DesignOp } from "./design.ts"
import {
  folderSetting,
  plainId,
  readCurrent,
  sessionsShowing,
  writeCurrent,
  type Place,
} from "./files.ts"
import {
  DESIGN_BOARD_VIEW_ID,
  DESIGN_TOOL,
  designBoardManifest,
} from "./manifest.ts"
import type {
  DesignEvents,
  DesignRequestAction,
  DesignRequests,
  DesignViewOpen,
} from "./protocol.ts"
import { createDesignStore, type Written } from "./store.ts"
import { runDesignTool } from "./tool.ts"

/** The most Designs one Client watches at once. */
const WATCH_LIMIT = 32

type Watch = {
  clientId: string
  sessionId: string
  file: string
  host: ExtensionHostContext
}

type Payload<A extends DesignRequestAction> = Partial<
  DesignRequests[A]["payload"]
>
type Handler<A extends DesignRequestAction> = (
  payload: Payload<A>,
  ctx: ExtensionRequestContext,
  host: ExtensionHostContext
) => Promise<DesignRequests[A]["result"]>

function emit<E extends keyof DesignEvents>(
  host: ExtensionHostContext,
  sessionId: string,
  event: E,
  payload: DesignEvents[E]
) {
  host.emit(sessionId, event, payload)
}

function opsOf(payload: { ops?: unknown }): DesignOp[] {
  if (!Array.isArray(payload.ops) || !payload.ops.length)
    throw new DesignRefusal("A change is a list of ops, at least one.")
  return payload.ops as DesignOp[]
}

const nameOf = (value: unknown) =>
  typeof value === "string" && value.trim() ? value : undefined

export function createDesignBoardHost(): ExtensionHostPart {
  const watches = new Map<string, Watch>()
  const store = createDesignStore(({ file, design, revision }: Written) => {
    for (const watch of watches.values())
      if (watch.file === file)
        emit(watch.host, watch.sessionId, "design_changed", {
          design,
          revision,
        })
  })
  const stopWhere = (predicate: (watch: Watch) => boolean) => {
    for (const [key, watch] of watches)
      if (predicate(watch)) watches.delete(key)
  }

  /**
   * Tell `sessionId`'s Clients its Current Design is now `design`: through
   * `host`, and, when that answers only the asking Client, through each
   * other Client watching a Design in that Session.
   */
  function currentChanged(
    sessionId: string,
    design: string | null,
    host: ExtensionHostContext,
    asking?: string
  ) {
    emit(host, sessionId, "current_changed", { design })
    if (asking === undefined) return
    const told = new Set([asking])
    for (const watch of watches.values())
      if (watch.sessionId === sessionId && !told.has(watch.clientId)) {
        told.add(watch.clientId)
        emit(watch.host, sessionId, "current_changed", { design })
      }
  }

  async function setCurrent(
    place: Place,
    design: string | null,
    host: ExtensionHostContext,
    asking?: string
  ) {
    if ((await readCurrent(place)) === design) return
    await writeCurrent(place, design)
    currentChanged(place.sessionId, design, host, asking)
  }

  const handlers: { [A in DesignRequestAction]: Handler<A> } = {
    state: async (_payload, ctx) => ({
      folder: folderSetting(ctx),
      current: await readCurrent(ctx),
    }),
    library: async (_payload, ctx) => ({
      folder: folderSetting(ctx),
      designs: await store.list(ctx),
    }),
    async open({ design }, ctx, host) {
      if (design !== null && design !== undefined) await store.read(ctx, design)
      await setCurrent(ctx, design ?? null, host, ctx.clientId)
      return {}
    },
    async create({ name }, ctx, host) {
      const record = await store.create(ctx, nameOf(name) ?? UNTITLED)
      await setCurrent(ctx, record.id, host, ctx.clientId)
      return { design: record.id }
    },
    async duplicate({ design, name, open }, ctx, host) {
      const copy = await store.duplicate(ctx, design, nameOf(name))
      if (open) await setCurrent(ctx, copy.id, host, ctx.clientId)
      return { design: copy.id }
    },
    async delete({ design }, ctx, host) {
      const id = await store.remove(ctx, design)
      for (const sessionId of await sessionsShowing(
        ctx.dataDir,
        ctx.projectPath,
        id
      )) {
        await writeCurrent({ ...ctx, sessionId }, null)
        currentChanged(sessionId, null, host, ctx.clientId)
      }
      return {}
    },
    read: ({ design }, ctx) => store.snapshot(ctx, design),
    async ops(payload, ctx) {
      const ops = opsOf(payload)
      const before = await store.read(ctx, payload.design)
      await store.change(ctx, payload.design, ops, {
        author: "user",
        summary: describeOps(before, ops),
      })
      return store.snapshot(ctx, payload.design)
    },
    undo: ({ design }, ctx) => store.undo(ctx, design),
    redo: ({ design }, ctx) => store.redo(ctx, design),
    history: ({ design }, ctx) => store.history(ctx, design),
    at: ({ design, step }, ctx) => store.at(ctx, design, step),
    restore: ({ design, step }, ctx) => store.restore(ctx, design, step),
    async watch({ design }, ctx, host) {
      const key = JSON.stringify([ctx.clientId, ctx.sessionId, plainId(design)])
      const file = await store.file(ctx, design)
      if (watches.has(key)) return {}
      const mine = [...watches.values()].filter(
        (watch) => watch.clientId === ctx.clientId
      )
      if (mine.length >= WATCH_LIMIT)
        throw new DesignRefusal("Too many Designs open on this Client.")
      watches.set(key, {
        clientId: ctx.clientId,
        sessionId: ctx.sessionId,
        file,
        host,
      })
      return {}
    },
    async unwatch({ design }, ctx) {
      watches.delete(JSON.stringify([ctx.clientId, ctx.sessionId, design]))
      return {}
    },
  }

  return {
    manifest: designBoardManifest,
    async callTool(call, host) {
      if (call.toolName !== DESIGN_TOOL)
        return { text: "Unknown Design Board tool.", isError: true }
      return runDesignTool(call, {
        store,
        current: (place) => readCurrent(place),
        setCurrent: (place, design) => setCurrent(place, design, host),
        show(place, design) {
          const payload: DesignViewOpen = { design }
          host.openView(place.sessionId, DESIGN_BOARD_VIEW_ID, payload)
        },
      })
    },
    async handleRequest(action, payload, ctx, host) {
      if (!Object.hasOwn(handlers, action))
        throw new Error("Unknown Design Board action.")
      const handler = handlers[
        action as DesignRequestAction
      ] as Handler<DesignRequestAction>
      const given = (
        typeof payload === "object" && payload !== null ? payload : {}
      ) as Payload<DesignRequestAction>
      return handler(given, ctx, host)
    },
    closeSession: (id) => stopWhere((watch) => watch.sessionId === id),
    closeClient: (id) => stopWhere((watch) => watch.clientId === id),
    close: () => stopWhere(() => true),
  }
}
