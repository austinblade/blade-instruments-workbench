import type { AgentEvent, ModelChoice } from "@workbench/agent-runtime"

import type { RpcConnection } from "./rpc.ts"

type Usage = Extract<AgentEvent, { type: "usage" }>["usage"]

/*
 * A pi child's model, Thinking Level and Usage, through its RPC: what a
 * Session runs on (get_state), choosing another (set_model and
 * set_thinking_level, which pi applies from its next model request), and
 * what it has used (get_session_stats), and whose Models it can use
 * (get_available_models).
 */

/** What the child runs on now, or null if pi has no model. */
export async function runsOn(
  connection: RpcConnection
): Promise<ModelChoice | null> {
  const state = await connection.send({ type: "get_state" })
  if (state.command !== "get_state") throw new Error("pi answered oddly")
  const { model, thinkingLevel } = state.data
  return model
    ? { providerId: model.provider, modelId: model.id, thinking: thinkingLevel }
    : null
}

/** Run on `choice` from the next model request; pi clamps the level. */
export async function runOn(connection: RpcConnection, choice: ModelChoice) {
  const set = await connection.send({
    type: "set_model",
    provider: choice.providerId,
    modelId: choice.modelId,
  })
  if (set.command !== "set_model") throw new Error("pi answered oddly")
  await connection.send({ type: "set_thinking_level", level: choice.thinking })
  const now = await runsOn(connection)
  if (!now) throw new Error("pi has no model after choosing one")
  return now
}

/** Report Usage when the child can still provide it. */
export async function reportUsage(
  session: { id: string; connection: RpcConnection; ended: boolean },
  emit: (event: AgentEvent) => void,
  log: (line: string) => void
) {
  try {
    emit({ type: "usage", usage: await usageOf(session.connection) })
  } catch (error) {
    if (!session.ended) log(`Session ${session.id}: no usage: ${String(error)}`)
  }
}

/** What the Session has used, as far as pi knows. */
export async function usageOf(connection: RpcConnection): Promise<Usage> {
  const stats = await connection.send({ type: "get_session_stats" })
  if (stats.command !== "get_session_stats")
    throw new Error("pi answered oddly")
  const { cost, contextUsage, tokens } = stats.data
  const context = contextUsage?.percent
  const total = tokens?.total
  return {
    ...(typeof context === "number" ? { context } : {}),
    ...(typeof total === "number" ? { tokens: total } : {}),
    ...(typeof cost === "number" ? { cost } : {}),
  }
}

/** The Model Providers whose Models the child can use now, by id. */
export async function providersOf(connection: RpcConnection) {
  const response = await connection.send({ type: "get_available_models" })
  if (response.command !== "get_available_models")
    throw new Error("pi answered oddly")
  return [...new Set(response.data.models.map((model) => model.provider))]
}
