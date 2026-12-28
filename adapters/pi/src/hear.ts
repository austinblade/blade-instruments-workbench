import type { AgentEvent, RuntimeKeep } from "@workbench/agent-runtime"

import { heardAside } from "./asides.ts"
import {
  cacheOf,
  settled as budgetSettled,
  type BudgetNeeds,
} from "./context-budget.ts"
import { handleKeepRequest } from "./keep-wire.ts"
import type { Kept } from "./kept.ts"
import { REFRESHED_ENTRY } from "./model-refresh.ts"
import type { PiRecord } from "./rpc.ts"
import { reportUsage } from "./session-model.ts"
import { handleToolRequest } from "./tool-wire.ts"

export type HearNeeds = {
  /** What the Host keeps as the Session compacts (keep-wire.ts). */
  keep?: RuntimeKeep
  log: (line: string) => void
  /** Tell the Session's listeners. */
  emit: (events: AgentEvent[]) => void
  /** Refresh its models, if an Account change waits for it to settle. */
  refresh: () => void
  budget: BudgetNeeds
}

/**
 * What a Session's pi child said, heard in the workbench's words: an aside
 * or a request of the adapter's own is answered here, and everything else
 * is translated and told. Once it settles, it refreshes, compacts as its
 * Context Budget says, and reports its Usage.
 */
export function hear(session: Kept, record: PiRecord, needs: HearNeeds) {
  const { keep, log, emit } = needs
  if (heardAside(session, record)) return
  if (record.type === "extension_ui_request") {
    const tell = (event: AgentEvent) => emit([event])
    if (handleToolRequest(record, session, log)) return
    if (handleKeepRequest(record, session, { keep, emit: tell, log })) return
    const question = session.dialogs.asked(record)
    if (question) emit([{ type: "question_asked", question }])
    return
  }
  if (record.type === "extension_error")
    return log(`pi extension failed: ${record.error}`)
  if (
    record.type === "entry_appended" &&
    record.entry.type === "custom" &&
    record.entry.customType === REFRESHED_ENTRY
  ) {
    session.refreshAcknowledged = true
    return
  }
  const events = session.translation.read(record)
  if (record.type === "turn_end") session.cache = cacheOf(record.message)
  if (record.type === "agent_settled") {
    needs.refresh()
    void budgetSettled(session, needs.budget).catch((error) =>
      log(`Session ${session.id}: ${String(error)}`)
    )
  }
  emit(events)
  if (record.type === "turn_end" || record.type === "agent_settled")
    void reportUsage(session, (event) => emit([event]), log)
}
