import type { RpcConnection } from "./rpc.ts"

export type Branch = { kind: "fork"; promptIndex: number } | { kind: "clone" }

/**
 * Ask a pi child already holding the source session to fork before its
 * `promptIndex`-th Prompt, or clone at its current end, and return the new
 * session's id.
 */
export async function branchChild(
  connection: RpcConnection,
  branch: Branch
): Promise<string> {
  if (branch.kind === "clone") {
    await connection.send({ type: "clone" })
  } else {
    const listed = await connection.send({ type: "get_fork_messages" })
    if (listed.command !== "get_fork_messages")
      throw new Error("pi answered oddly")
    const entry = listed.data.messages[branch.promptIndex]
    if (entry) {
      await connection.send({ type: "fork", entryId: entry.entryId })
    } else {
      await connection.send({ type: "new_session" })
    }
  }
  const state = await connection.send({ type: "get_state" })
  if (state.command !== "get_state") throw new Error("pi answered oddly")
  return state.data.sessionId
}
