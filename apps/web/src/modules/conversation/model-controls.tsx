import {
  clampThinking,
  sameModel,
  type Model,
  type ModelChoice,
} from "@workbench/host-api"

import { useHost, useModels, useProviders } from "@/modules/connection"

import { ModelPicker } from "./model-picker"
import { ThinkingPicker } from "./thinking-picker"

/**
 * What the Session runs on, chosen on its Composer: the model and thinking
 * pickers. A choice applies to this Session from the Agent's next model
 * request; Save as default makes it what new Sessions open on.
 */
export function ModelControls({
  sessionId,
  current,
  choose,
  failed,
  compact = false,
}: {
  sessionId?: string
  current: ModelChoice | null
  choose?: (choice: ModelChoice) => void
  failed: (message: string) => void
  compact?: boolean
}) {
  const host = useHost()
  const providers = useProviders()
  const { catalog, refresh } = useModels()
  const models = catalog?.models ?? []
  const model = models.find(
    (m) =>
      current && m.providerId === current.providerId && m.id === current.modelId
  )
  const providerName = (id: string) =>
    providers?.find((p) => p.id === id)?.name ?? id

  const runOn = (choice: ModelChoice) => {
    if (choose) {
      choose(choice)
      return
    }
    if (!sessionId) return
    void host
      .chooseModel(sessionId, choice)
      .catch((error: Error) => failed(error.message))
  }

  const chooseModel = (chosen: Model) =>
    runOn({
      providerId: chosen.providerId,
      modelId: chosen.id,
      thinking: clampThinking(chosen.thinking, current?.thinking ?? "medium"),
    })

  const isDefault =
    !!current &&
    sameModel(current, catalog?.default ?? null) &&
    current.thinking === catalog?.default?.thinking

  return (
    <>
      <ModelPicker
        current={current}
        models={models}
        providerName={providerName}
        choose={chooseModel}
        isDefault={isDefault}
        compact={compact}
        saveDefault={async () => {
          if (!current) return
          await host.saveDefaultModel(current)
          refresh()
        }}
      />
      {current && (
        <ThinkingPicker
          level={current.thinking}
          levels={model?.thinking ?? [current.thinking]}
          compact={compact}
          choose={(thinking) => runOn({ ...current, thinking })}
        />
      )}
    </>
  )
}
