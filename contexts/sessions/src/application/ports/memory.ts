import type { ModelChoice } from "@workbench/host-api"

import type {
  AttachmentStore,
  DefaultModelStore,
  NamingStore,
  SessionStore,
  SuggestingStore,
  SkillCatalog,
  AgentCatalog,
  ContextStore,
  ContextChoices,
} from "./index.ts"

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

/** A setting that is on until turned off, for this run of the Host only. */
function memorySwitch() {
  let on = true
  return { read: () => on, save: (turned: boolean) => void (on = turned) }
}

/** Suggest a next Prompt, for this run of the Host only. */
export const memorySuggesting = (): SuggestingStore => memorySwitch()

/** Name Sessions automatically, for this run of the Host only. */
export const memoryNaming = (): NamingStore => memorySwitch()
/** The Context Budget kept for this run of the Host only. */
export function memoryContext(): ContextStore {
  let choices: ContextChoices = { models: [], compactsAutomatically: true }
  return { read: () => choices, save: (chosen) => void (choices = chosen) }
}

/** Attachments kept for this run of the Host only. */
export function memoryAttachments(): AttachmentStore {
  const kept = new Map<string, Map<string, string>>()
  let ids = 0
  return {
    keep(sessionId, { data, ...attachment }) {
      const id = `attachment-${++ids}`
      const session = kept.get(sessionId) ?? new Map<string, string>()
      kept.set(sessionId, session.set(id, data))
      const size = Math.floor((data.length * 3) / 4)
      return {
        id,
        ...attachment,
        size: size - (data.match(/=+$/)?.[0].length ?? 0),
      }
    },
    read(sessionId, attachmentId) {
      const data = kept.get(sessionId)?.get(attachmentId)
      if (data === undefined)
        throw new Error(`There is no Attachment ${attachmentId}`)
      return data
    },
    remove: (sessionId) => void kept.delete(sessionId),
  }
}

/** No Skills for any Session. */
export function noSkills(): SkillCatalog {
  return { forProject: async () => [] }
}

/** No Named Agents: every Session's Agent is the Default Agent. */
export function noAgents(): AgentCatalog {
  return { forProject: async () => [] }
}
