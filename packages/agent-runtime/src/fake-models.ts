import { clampThinking, type ThinkingLevel } from "@workbench/host-api"

import type { ModelChoice, RuntimeModel } from "./port.ts"

/*
 * The Fake Runtime's Models: what each provider offers, scripted by a test
 * with `offers`, else one Model per provider. Only a signed-in provider's
 * Models are offered.
 */

const ALL: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high"]

/**
 * A Model as a test scripts it: thinking at every level, and seeing
 * images, unless it says.
 */
export type FakeModel = {
  id: string
  name: string
  thinking?: ThinkingLevel[]
  images?: boolean
}

export class FakeModels {
  private readonly offered = new Map<string, RuntimeModel[]>()

  /** `providerId` offers `models`, in this order, from now on. */
  offers(providerId: string, models: FakeModel[]) {
    this.offered.set(
      providerId,
      models.map(({ id, name, thinking = ALL, images = true }) => ({
        providerId,
        id,
        name,
        thinking,
        images,
      }))
    )
  }

  /** Every Model the signed-in providers offer. */
  available(signedIn: readonly string[]): RuntimeModel[] {
    return signedIn.flatMap(
      (providerId) =>
        this.offered.get(providerId) ?? [
          {
            providerId,
            id: `${providerId}-model`,
            name: "Model",
            thinking: ALL,
            images: true,
          },
        ]
    )
  }

  /**
   * What `wanted` runs on, among the signed-in providers' Models: refused
   * if none offers it. With nothing wanted, their first Model at "medium".
   */
  resolve(
    signedIn: readonly string[],
    wanted?: ModelChoice
  ): ModelChoice | null {
    const models = this.available(signedIn)
    const model = wanted
      ? models.find(
          (m) => m.providerId === wanted.providerId && m.id === wanted.modelId
        )
      : models[0]
    if (!model) {
      if (wanted)
        throw new Error(
          `No signed-in provider offers ${wanted.providerId}/${wanted.modelId}`
        )
      return null
    }
    return {
      providerId: model.providerId,
      modelId: model.id,
      thinking: clampThinking(model.thinking, wanted?.thinking ?? "medium"),
    }
  }
}
