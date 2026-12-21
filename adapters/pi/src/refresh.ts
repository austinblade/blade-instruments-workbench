import { REFRESH_COMMAND } from "./model-refresh.ts"
import type { RpcConnection } from "./rpc.ts"

/*
 * The adapter's side of a model refresh: pi's RPC has no operation for
 * one, so the adapter runs the private command model-refresh.ts registers
 * in the child, and waits for the entry it appends.
 */

/**
 * Ask a child to read its models again. `acknowledged` says whether the
 * child has appended its entry since `reset` was called.
 */
export async function requestRefresh(
  connection: RpcConnection,
  acknowledgement: { reset(): void; acknowledged(): boolean }
) {
  const commands = await connection.send({ type: "get_commands" })
  // Without the extension, pi would send the slash command to the model.
  if (
    commands.command !== "get_commands" ||
    !commands.data.commands.some(
      ({ name, source }) => name === REFRESH_COMMAND && source === "extension"
    )
  )
    throw new Error("pi didn't load the model-refresh extension")
  acknowledgement.reset()
  const response = await connection.send({
    type: "prompt",
    message: `/${REFRESH_COMMAND}`,
  })
  if (
    response.command !== "prompt" ||
    response.data.disposition !== "handled" ||
    !acknowledgement.acknowledged()
  )
    throw new Error("pi didn't acknowledge the model refresh")
}

export type Refreshable = {
  id: string
  connection: RpcConnection
  ended: boolean
  prompting: number
  translation: { readonly working: boolean }
  refreshPending: boolean
  refreshing?: Promise<void>
  refreshAcknowledged: boolean
}

/** Reserve an idle child to refresh its models if an Account change arrived. */
export function scheduleRefresh(
  session: Refreshable,
  isClosed: () => boolean
): Promise<void> | undefined {
  if (session.refreshing) return session.refreshing
  const can =
    !isClosed() &&
    !session.ended &&
    !session.prompting &&
    !session.translation.working
  if (!session.refreshPending || !can) return
  session.refreshing = Promise.resolve().then(async () => {
    try {
      do {
        session.refreshPending = false
        await requestRefresh(session.connection, {
          reset: () => (session.refreshAcknowledged = false),
          acknowledged: () => session.refreshAcknowledged,
        })
      } while (session.refreshPending && !isClosed() && !session.ended)
    } finally {
      session.refreshing = undefined
    }
  })
  return session.refreshing
}

export async function waitRefresh(
  session: Refreshable,
  refresh: Promise<void> | undefined,
  log: (line: string) => void
) {
  try {
    await refresh
  } catch (error) {
    log(`Session ${session.id}: model refresh failed: ${String(error)}`)
  }
}
