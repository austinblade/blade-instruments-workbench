import {
  clampThinking,
  type Model,
  type ModelChoice,
  type ModelProvider,
  type ThinkingLevel,
} from "@workbench/host-api"

/*
 * The fake Host's Models (fake-host.ts): what each signed-in provider
 * offers, scripted by a Scenario with `offers`, else one Model each; and
 * the Default Model. A choice runs at the nearest Thinking Level its Model
 * supports, as on a real Host.
 */

const ALL: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high"]

/**
 * A Model as a Scenario names it: its id is its name, in kebab case. It
 * sees images unless it says.
 */
export type Offer = {
  name: string
  thinking?: ThinkingLevel[]
  images?: boolean
}

export const modelId = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9.]+/g, "-")

export class FakeModels {
  private readonly offered = new Map<string, Model[]>()
  default: ModelChoice | null = null

  private readonly providers: () => ModelProvider[]

  constructor(providers: () => ModelProvider[]) {
    this.providers = providers
  }

  /** The provider called `name` offers `models`, in this order. */
  offers(providerId: string, models: Offer[]) {
    this.offered.set(
      providerId,
      models.map(({ name, thinking = ALL, images = true }) => ({
        providerId,
        id: modelId(name),
        name,
        thinking,
        images,
      }))
    )
  }

  /** Every Model the signed-in providers offer. */
  get available(): Model[] {
    return this.providers()
      .filter((p) => p.account)
      .flatMap(
        (p) =>
          this.offered.get(p.id) ?? [
            {
              providerId: p.id,
              id: `${p.id}-model`,
              name: `${p.name} Model`,
              thinking: ALL,
              images: true,
            },
          ]
      )
  }

  /** What `wanted` runs on; with nothing wanted, the default or the first. */
  resolve(wanted?: ModelChoice | null): ModelChoice | null {
    const want = wanted ?? this.default
    const model = want
      ? this.available.find(
          (m) => m.providerId === want.providerId && m.id === want.modelId
        )
      : this.available[0]
    if (!model) {
      if (wanted) throw new Error(`Nobody offers ${wanted.modelId}`)
      return null
    }
    return {
      providerId: model.providerId,
      modelId: model.id,
      thinking: clampThinking(model.thinking, want?.thinking ?? "medium"),
    }
  }
}
