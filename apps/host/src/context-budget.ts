import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { ModelBudget } from "@workbench/host-api"
import type { ContextChoices, ContextStore } from "@workbench/sessions"

const DEFAULT: ContextChoices = { models: [], compactsAutomatically: true }

/**
 * The Context Budget a person chose (adr/0016), kept in the State Dir so it
 * outlives the Host. A file that is missing or unreadable means the
 * default.
 */
export function contextBudgetFile(stateDir: string): ContextStore {
  const path = join(stateDir, "context-budget.json")
  return {
    read() {
      try {
        const kept = JSON.parse(readFileSync(path, "utf8"))
        const { budget } = kept
        return {
          ...(Number.isInteger(budget) && budget > 0 && { budget }),
          models: ModelBudget.array().parse(kept.models ?? []),
          compactsAutomatically: kept.compactsAutomatically !== false,
        }
      } catch {
        return { ...DEFAULT }
      }
    },
    save(choices) {
      mkdirSync(stateDir, { recursive: true })
      writeFileSync(`${path}.next`, `${JSON.stringify(choices, null, 2)}\n`)
      renameSync(`${path}.next`, path)
    },
  }
}
