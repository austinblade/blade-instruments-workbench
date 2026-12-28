import {
  DEFAULT_CONTEXT_BUDGET,
  type Command,
  type ContextSettings,
  type Event,
} from "@workbench/host-api"

/*
 * The fake Host's Context Budget (fake-host.ts, adr/0016): the Host's and
 * each Model's, whether Sessions compact automatically, and each Session
 * a person asked to compact now, in `compacted`.
 */
export class FakeContext {
  settings: ContextSettings = {
    budget: DEFAULT_CONTEXT_BUDGET,
    isDefault: true,
    models: [],
    compactsAutomatically: true,
  }
  /** Each Session a person asked to compact now, in order. */
  readonly compacted: string[] = []
  private readonly record: (sessionId: string, event: Event) => void

  constructor(record: (sessionId: string, event: Event) => void) {
    this.record = record
  }

  /** What `command` answers, if it is about the context. */
  run(command: Command) {
    switch (command.type) {
      case "context_settings":
        return Promise.resolve(this.settings)
      case "set_context_budget": {
        const { budget } = command
        this.settings = {
          ...this.settings,
          budget: budget ?? DEFAULT_CONTEXT_BUDGET,
          isDefault: budget === null,
        }
        return Promise.resolve({})
      }
      case "set_model_budget": {
        const { providerId, modelId, budget } = command
        const others = this.settings.models.filter(
          (m) => m.providerId !== providerId || m.modelId !== modelId
        )
        this.settings = {
          ...this.settings,
          models:
            budget === null
              ? others
              : [...others, { providerId, modelId, budget }],
        }
        return Promise.resolve({})
      }
      case "compact_automatically":
        if (command.sessionId)
          this.record(command.sessionId, {
            type: "compacts_automatically",
            on: command.on,
          })
        else
          this.settings = {
            ...this.settings,
            compactsAutomatically: command.on,
          }
        return Promise.resolve({})
      case "compact":
        this.compacted.push(command.sessionId)
        return Promise.resolve({})
      default:
        return undefined
    }
  }
}
