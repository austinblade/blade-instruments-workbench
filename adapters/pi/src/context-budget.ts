import type {
  RuntimeModel,
  RuntimeSessionTools,
} from "@workbench/agent-runtime"

import { keepReserve, modelKey, overrideFor } from "./compaction.ts"
import { COMPACT_AT_TURN_END } from "./keep-extension.ts"
import { RELOAD_COMMAND } from "./model-refresh.ts"
import type { RpcConnection } from "./rpc.ts"
import { runsOn } from "./session-model.ts"
import { registerTools } from "./tool-wire.ts"

/*
 * Where a pi child compacts (adr/0016, compaction.ts). Its Context Budget
 * becomes its Model's reserve in pi's private settings, which the child
 * reads again, when it is idle, if it started with another; whether it
 * compacts at all is pi's auto-compaction, set for the child alone. pi's
 * own compaction aborts a Run, so Compact now during one asks the
 * adapter's extension to compact at the end of the turn
 * (keep-extension.ts); if the Run ends first, it compacts once it settles.
 */

export type Budgeted = {
  id: string
  connection: RpcConnection
  ended: boolean
  prompting: number
  translation: { readonly working: boolean }
  /** The Host's Agent Tools, registered again after a reload. */
  tools?: RuntimeSessionTools
  /** Where it compacts, as the Host last said; null if not at all. */
  budget?: number | null
  /** The reserve each Model had in pi's settings as the child read them. */
  reserves: Record<string, number>
  /** Whether pi's auto-compaction is on in the child, as last set. */
  automatic?: boolean
  /** It reads its settings again once it settles. */
  reloadPending?: boolean
  /** A person asked it to compact, and it hasn't yet. */
  compactAsked?: boolean
  /** What they said its summary should keep, if they did. */
  compactInstructions?: string
}

export type BudgetNeeds = {
  agentDir: string
  models(): Promise<RuntimeModel[]>
  log(line: string): void
}

const idle = (session: Budgeted) =>
  !session.translation.working && session.prompting === 0

/** The child compacts at `tokens`, or not at all if null. */
export async function compactAt(
  session: Budgeted,
  tokens: number | null,
  needs: BudgetNeeds
) {
  session.budget = tokens
  if (tokens !== null) await keepBudget(session, tokens, needs)
  await automatic(session, tokens !== null)
}

/** Its Model's reserve in pi's settings, read again if it changed. */
async function keepBudget(
  session: Budgeted,
  tokens: number,
  needs: BudgetNeeds
) {
  const model = await runsOn(session.connection)
  if (!model) return
  const window = (await needs.models()).find(
    (m) => m.providerId === model.providerId && m.id === model.modelId
  )?.window
  if (!window) return
  const key = modelKey(model.providerId, model.modelId)
  const override = overrideFor(tokens, window)
  const reserve = override.reserveTokens
  keepReserve(needs.agentDir, key, override)
  if (session.reserves[key] === reserve) return
  if (!idle(session)) return void (session.reloadPending = true)
  await reload(session)
  session.reserves[key] = reserve
}

/** pi's auto-compaction, for this child; set again after a reload. */
async function automatic(session: Budgeted, on: boolean) {
  if (session.automatic === on) return
  await session.connection.send({ type: "set_auto_compaction", enabled: on })
  session.automatic = on
}

/**
 * The child reads its settings again, through the adapter's extension. A
 * reload forgets the Host's Agent Tools, so they're registered again.
 */
async function reload(session: Budgeted) {
  const response = await session.connection.send({
    type: "prompt",
    message: `/${RELOAD_COMMAND}`,
  })
  if (response.command !== "prompt" || response.data.disposition !== "handled")
    throw new Error("pi didn't read its settings again")
  await registerTools(session.connection, session.tools)
  // Reloading reads pi's auto-compaction from its settings too.
  session.automatic = undefined
}

/** Compact now if idle; or at the end of the turn, or once the Run settles. */
export async function compactNow(
  session: Budgeted,
  log: (line: string) => void,
  instructions?: string
) {
  if (!idle(session)) {
    session.compactAsked = true
    session.compactInstructions = instructions
    // An extension command runs at once, even during a Run.
    await session.connection.send({
      type: "prompt",
      message: `/${COMPACT_AT_TURN_END} ${instructions ?? ""}`.trim(),
    })
    return
  }
  void session.connection
    .send({ type: "compact", customInstructions: instructions })
    .catch((error) => log(`Session ${session.id}: didn't compact: ${error}`))
}

/** The child settled: it reloads, and compacts, if either waited. */
export async function settled(session: Budgeted, needs: BudgetNeeds) {
  if (session.ended) return
  if (session.reloadPending) {
    session.reloadPending = false
    const { budget } = session
    session.reserves = {}
    await compactAt(session, budget ?? null, needs)
  }
  if (session.compactAsked) {
    session.compactAsked = false
    await compactNow(session, needs.log, session.compactInstructions)
  }
}

/** What a model request read from and wrote to the cache, if pi said. */
export function cacheOf(message: unknown) {
  const usage = (message as { usage?: Record<string, unknown> })?.usage
  const read = usage?.cacheRead
  const write = usage?.cacheWrite
  return typeof read === "number" && typeof write === "number"
    ? { read, write }
    : undefined
}
