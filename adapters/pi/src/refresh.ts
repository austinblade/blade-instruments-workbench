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
