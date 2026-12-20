import type { Model, ModelChoice } from "@workbench/host-api"

/*
 * The Models as the model picker lays them out: by provider, in the order
 * the Host lists them; or, while I search, every Model whose name has
 * every word I typed. Most of the time the Model wanted is its family's
 * newest, so a browse hides older versions until asked; a search never
 * does.
 */

export type ProviderGroup = { providerId: string; models: Model[] }

export const modelKey = (model: Pick<Model, "providerId" | "id">) =>
  `${model.providerId}/${model.id}`

export const choiceKey = (choice: ModelChoice) =>
  `${choice.providerId}/${choice.modelId}`

/** The Models grouped by provider, each provider where it first appears. */
export function byProvider(models: readonly Model[]): ProviderGroup[] {
  const groups = new Map<string, Model[]>()
  for (const model of models)
    groups.set(model.providerId, [
      ...(groups.get(model.providerId) ?? []),
      model,
    ])
  return [...groups].map(([providerId, models]) => ({ providerId, models }))
}

/** The Models whose names have every word of `query`, in any case. */
export function search(models: readonly Model[], query: string): Model[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return models.filter((model) => {
    const name = model.name.toLowerCase()
    return words.every((word) => name.includes(word))
  })
}

/** A Model's version, as numbers: `Claude Opus 5.5` is [5, 5]. */
function versionOf(model: Model): number[] {
  const found = model.name.match(/\d+(?:\.\d+)*/)
  return found ? found[0].split(".").map(Number) : []
}

/** A Model's family within its provider: its name without the version. */
function familyOf(model: Model) {
  const name = model.name
    .replace(/\([^)]*\)/g, "")
    .replace(/\blatest\b/i, "")
    .replace(/\b\d+[km]\b/i, "")
    .replace(/\d+(?:\.\d+)*/, "")
  return `${model.providerId} ${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()}`
}

/** Whether version `a` is newer than `b`. */
function newer(a: number[], b: number[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x > y
  }
  return false
}

/**
 * The keys of the Models a newer version in their family supersedes. A
 * Model with no version is never older.
 */
export function olderVersions(models: readonly Model[]): Set<string> {
  const newest = new Map<string, number[]>()
  for (const model of models) {
    const family = familyOf(model)
    const best = newest.get(family)
    const version = versionOf(model)
    if (!best || newer(version, best)) newest.set(family, version)
  }
  return new Set(
    models
      .filter((model) => {
        const version = versionOf(model)
        return (
          version.length > 0 && newer(newest.get(familyOf(model))!, version)
        )
      })
      .map(modelKey)
  )
}
