import type { Command } from "@workbench/host-api"
import type { Sessions } from "@workbench/sessions"

/*
 * A Session's context over the Host API: its Context Budget and
 * Compaction (adr/0014). Its Model is a Session command, and the Default
 * Model a Setting (command-groups.ts).
 */

export const MODEL_COMMANDS = new Set<Command["type"]>([
  "context_settings",
  "set_context_budget",
  "set_model_budget",
  "compact_automatically",
  "compact",
])

export async function runModels(
  command: Command,
  sessions: Sessions
): Promise<unknown> {
  switch (command.type) {
    case "context_settings":
      return sessions.contextSettings()
    case "set_context_budget":
      sessions.setContextBudget(command.budget)
      return {}
    case "set_model_budget": {
      const { providerId, modelId, budget } = command
      await sessions.setModelBudget(
        { providerId, modelId, thinking: "off" },
        budget
      )
      return {}
    }
    case "compact_automatically":
      await sessions.compactAutomatically(command.on, command.sessionId)
      return {}
    case "compact":
      await sessions.compact(command.sessionId)
      return {}
  }
}
