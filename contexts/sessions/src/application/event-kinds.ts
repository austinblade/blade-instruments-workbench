import type { Event } from "@workbench/host-api"

/** Events the Host stamps with when they happened. */
export const TIMED = new Set<Event["type"]>([
  "thinking_text",
  "thinking_ended",
  "tool_call_started",
  "tool_call_ended",
])

/** Events that change how the Rail lists a Session. */
export const LISTED = new Set<Event["type"]>([
  "prompted",
  "run_started",
  "run_settled",
  "question_asked",
  "question_answered",
  "titled",
  "renamed",
  "pinned",
  "archived",
  "read",
])
