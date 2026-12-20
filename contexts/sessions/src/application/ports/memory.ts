import type { ModelChoice } from "@workbench/host-api"

import type { DefaultModelStore, SessionStore } from "./index.ts"

// The ports kept in memory, for this run of the Host only: what the use
// cases fall back on when apps/host passes no adapter.

/** A Session Store that keeps nothing past this Host. */
export function forgetful(): SessionStore {
  return { load: () => [], append: () => {}, remove: () => {} }
}

/** A Default Model kept for this run of the Host only. */
export function memoryDefaults(): DefaultModelStore {
  let model: ModelChoice | null = null
  return { read: () => model, save: (chosen) => void (model = chosen) }
}
