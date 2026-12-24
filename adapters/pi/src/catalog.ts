import type { RuntimeModel, ThinkingLevel } from "@workbench/agent-runtime"

/*
 * pi's models as the port's Models. The Thinking Levels a model supports
 * are pi-ai's getSupportedThinkingLevels, which pi's package doesn't
 * export: none but "off" without reasoning, and xhigh and max only where
 * its thinking level map names them.
 */

/** The fields of a pi model the catalog reads. */
export type PiModel = {
  provider: string
  id: string
  name?: string
  reasoning?: boolean
  /** What it takes in: "text", and "image" if it sees images. */
  input?: readonly string[]
  thinkingLevelMap?: Partial<Record<ThinkingLevel, unknown>>
  /** How many tokens of context it holds. */
  contextWindow?: number
}

const LEVELS: ThinkingLevel[] = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
]

export function thinkingLevels(model: PiModel): ThinkingLevel[] {
  if (!model.reasoning) return ["off"]
  return LEVELS.filter((level) => {
    const mapped = model.thinkingLevelMap?.[level]
    if (mapped === null) return false
    return level === "xhigh" || level === "max" ? mapped !== undefined : true
  })
}

export const runtimeModel = (model: PiModel): RuntimeModel => ({
  providerId: model.provider,
  id: model.id,
  name: model.name ?? model.id,
  thinking: thinkingLevels(model),
  images: model.input?.includes("image") ?? false,
  ...(model.contextWindow ? { window: model.contextWindow } : {}),
})
