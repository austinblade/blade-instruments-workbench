import type { PiRecord, RpcConnection } from "./rpc.ts"

/*
 * Small things the runtime does with a pi child that aren't its Sessions'
 * story: waiting a bounded time, and turning down a dialog.
 */

/**
 * An extension asked the person something. The port has no Question yet,
 * so a dialog is cancelled at once rather than leaving the Agent waiting
 * on an answer nobody can give; the rest is dropped.
 */
export function cancelDialog(
  sessionId: string,
  connection: RpcConnection,
  request: Extract<PiRecord, { type: "extension_ui_request" }>,
  log: (line: string) => void
) {
  const dialog = ["select", "confirm", "input", "editor"]
  if (!dialog.includes(request.method)) return
  log(
    `Session ${sessionId}: cancelled pi's ${request.method}: the port has no Question yet`
  )
  connection.answer({
    type: "extension_ui_response",
    id: request.id,
    cancelled: true,
  })
}

/** `promise`, unless it takes longer than `ms`. */
export function within<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
