import type { AgentEvent, RuntimeKeep } from "@workbench/agent-runtime"
import type { RpcExtensionUIRequest } from "@earendil-works/pi-coding-agent"

import { COMPACTION, KEEP } from "./keep-extension.ts"
import type { RpcConnection } from "./rpc.ts"

/*
 * The adapter's half of keep-extension.ts: it answers the extension's
 * question of what to keep with the Host's answer, and passes on, as
 * Events, the Compactions the extension makes itself.
 */

type Keeping = {
  id: string
  connection: RpcConnection
  /** A person asked it to compact, and it hasn't yet. */
  compactAsked?: boolean
}

/** Whether `request` was the extension's; if so, it is answered. */
export function handleKeepRequest(
  request: RpcExtensionUIRequest,
  session: Keeping,
  needs: {
    keep?: RuntimeKeep
    emit(event: AgentEvent): void
    log(line: string): void
  }
): boolean {
  if (request.method === "notify" && request.message.startsWith(COMPACTION)) {
    const event = JSON.parse(request.message.slice(COMPACTION.length))
    if (event.type === "compacted") session.compactAsked = false
    needs.emit(event as AgentEvent)
    return true
  }
  if (request.method !== "input" || request.title !== KEEP) return false
  const { id } = request
  void (needs.keep ? needs.keep(session.id) : Promise.resolve(undefined))
    .then((kept) =>
      session.connection.answer(
        kept
          ? {
              type: "extension_ui_response",
              id,
              value: JSON.stringify(kept),
            }
          : { type: "extension_ui_response", id, cancelled: true }
      )
    )
    .catch((error: unknown) => {
      needs.log(`Session ${session.id}: couldn't say what to keep: ${error}`)
      session.connection.answer({
        type: "extension_ui_response",
        id,
        cancelled: true,
      })
    })
  return true
}
