import { readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { JsonAgentSessionEvent } from "@earendil-works/pi-coding-agent"
import type { AgentEvent } from "@workbench/agent-runtime"

import type { KeepDetails } from "./keep-extension.ts"

/*
 * pi's compaction in the workbench's words (adr/0016). pi compacts once a
 * turn takes its context past `contextWindow - reserveTokens`, between
 * turns, and its Run carries on; and on overflow, then retries. Its settings
 * hold no budget, only that reserve, per Model: so the adapter writes each
 * Model's reserve into pi's private settings (adr/0004) as its window less
 * the Context Budget, and what it keeps unsummarised as a quarter of the
 * budget, never more than pi's own 20k. pi reads them as a child starts or
 * reloads.
 */

type Compaction = Extract<
  JsonAgentSessionEvent,
  { type: "compaction_start" | "compaction_end" }
>

/** Why pi compacted, as the workbench says it. */
const REASONS = {
  manual: "asked",
  threshold: "budget",
  overflow: "too_long",
} as const

/** The workbench's Event for one of pi's compaction events. */
export function compactionEvent(event: Compaction): AgentEvent {
  const reason = REASONS[event.reason]
  if (event.type === "compaction_start") return { type: "compacting", reason }
  const { result } = event
  if (!result) return { type: "compacted", reason, failed: true }
  return {
    type: "compacted",
    reason,
    before: result.tokensBefore,
    ...(result.estimatedTokensAfter !== undefined && {
      after: result.estimatedTokensAfter,
    }),
    // The Workbench's summary of the span, if it wrote the Compaction.
    ...summaryOf(result.details),
  }
}

function summaryOf(details: unknown) {
  const summary = (details as Partial<KeepDetails> | undefined)?.workbench
  return typeof summary === "string" ? { summary } : {}
}

/** pi's key for a Model's settings: `provider/modelId`. */
export const modelKey = (providerId: string, modelId: string) =>
  `${providerId}/${modelId}`

/** What pi keeps unsummarised by default, in tokens. */
const KEEP_RECENT = 20_000

/** A Model's compaction settings in pi, for a budget and its window. */
export const overrideFor = (budget: number, window: number) => ({
  reserveTokens: Math.max(0, window - budget),
  keepRecentTokens: Math.min(KEEP_RECENT, Math.floor(budget / 4)),
})
type Override = ReturnType<typeof overrideFor>

/** The reserve each Model has in pi's private settings, by `modelKey`. */
export function reserves(agentDir: string): Record<string, number> {
  const overrides = readSettings(agentDir).compaction?.modelOverrides ?? {}
  return Object.fromEntries(
    Object.entries(overrides).flatMap(([key, entry]) =>
      typeof entry?.reserveTokens === "number"
        ? [[key, entry.reserveTokens]]
        : []
    )
  )
}

/**
 * Keep `key`'s compaction settings at `override` in pi's private settings,
 * and everything else there as it is.
 */
export function keepReserve(agentDir: string, key: string, override: Override) {
  const settings = readSettings(agentDir)
  const compaction = settings.compaction ?? {}
  const overrides = compaction.modelOverrides ?? {}
  const kept = overrides[key]
  if (
    kept?.reserveTokens === override.reserveTokens &&
    kept.keepRecentTokens === override.keepRecentTokens
  )
    return
  const path = join(agentDir, "settings.json")
  const next = {
    ...settings,
    compaction: {
      ...compaction,
      modelOverrides: {
        ...overrides,
        [key]: { ...kept, ...override },
      },
    },
  }
  writeFileSync(`${path}.next`, `${JSON.stringify(next, null, 2)}\n`, {
    mode: 0o600,
  })
  renameSync(`${path}.next`, path)
}

type Settings = {
  compaction?: {
    modelOverrides?: Record<
      string,
      { reserveTokens?: number; keepRecentTokens?: number } | undefined
    >
  }
} & Record<string, unknown>

function readSettings(agentDir: string): Settings {
  try {
    return JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8"))
  } catch {
    return {}
  }
}
