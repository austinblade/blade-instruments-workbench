import type { Event } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type { Clock, SessionStore } from "./ports/index.ts"

export type RestoringNeeds = {
  store: SessionStore
  clock: Clock
  add(id: string, project: string, events: Event[]): Session
  sleep(id: string): void
  record(session: Session, event: Event): void
}

/**
 * The Sessions kept by an earlier Host join this one, asleep (adr/0010). A
 * Run it stopped in is over: it ends Interrupted, with any Question it
 * asked, and what waited for it still waits.
 */
export function restoreKept({
  store,
  clock,
  add,
  sleep,
  record,
}: RestoringNeeds) {
  for (const { id, events } of store.load()) {
    const opened = events[0]
    if (opened?.type !== "opened") continue
    const session = add(id, opened.project, events)
    sleep(id)
    if (session.status !== "idle")
      record(session, {
        type: "run_settled",
        interrupted: true,
        at: clock.now(),
      })
  }
}
