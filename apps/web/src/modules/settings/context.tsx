import {
  compactsAt,
  type ContextSettings,
  type Model,
} from "@workbench/host-api"
import { useEffect, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useHost, useModels } from "@/modules/connection"

/*
 * Context, in Settings (adr/0014): the Context Budget every Model compacts
 * at, or 80% of its window if that is less; where each Model compacts, and
 * its own budget if it has one, never more than its window; and whether
 * new Sessions compact automatically. Changes apply from each Session's
 * next Prompt.
 */

const PRESETS = [400_000, 250_000, 150_000] as const

const k = (tokens: number) =>
  tokens >= 1_000_000
    ? `${Number((tokens / 1_000_000).toFixed(1))}M`
    : `${Math.round(tokens / 1000)}k`

/** Tokens, as a person types them: "300", "300k", "1M"; thousands if bare. */
const typed = (text: string) => {
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*$/.exec(text)
  if (!match) return undefined
  const unit = match[2]?.toLowerCase() === "m" ? 1_000_000 : 1000
  const tokens = Math.round(Number(match[1]) * unit)
  return tokens > 0 ? tokens : undefined
}

export function ContextSection() {
  const host = useHost()
  const { catalog } = useModels()
  const [settings, setSettings] = useState<ContextSettings>()
  const [asked, ask] = useState(0)
  useEffect(() => {
    let live = true
    host.contextSettings().then(
      (read) => live && setSettings(read),
      () => {}
    )
    return () => {
      live = false
    }
  }, [host, asked])
  const changed = (change: Promise<unknown>) =>
    void change.finally(() => ask((n) => n + 1))
  if (!settings) return <div data-context-settings />
  return (
    <div data-context-settings className="flex flex-col gap-6">
      <Row
        title="Context Budget"
        says="Every Model compacts its context here, or at 80% of its window if that is less. A smaller budget keeps the Agent sharper, and compacts it sooner."
        action={
          <Budget
            settings={settings}
            onBudget={(budget) => changed(host.setContextBudget(budget))}
          />
        }
      />
      <div className="flex flex-col gap-2 border-b border-border pb-6">
        <p className="text-body font-medium text-foreground">By Model</p>
        <ul className="flex flex-col">
          {(catalog?.models ?? []).map((model) => (
            <ModelRow
              key={`${model.providerId}/${model.id}`}
              model={model}
              settings={settings}
              onBudget={(budget) =>
                changed(
                  host.setModelBudget({ ...model, modelId: model.id }, budget)
                )
              }
            />
          ))}
        </ul>
      </div>
      <Row
        title="Compact automatically"
        titleId="settings-compact-automatically"
        says="New Sessions compact as their context reaches its budget. Open Sessions keep their own setting."
        action={
          <Switch
            aria-labelledby="settings-compact-automatically"
            checked={settings.compactsAutomatically}
            onCheckedChange={(on) => changed(host.compactAutomatically(on))}
          />
        }
      />
    </div>
  )
}

function Budget({
  settings,
  onBudget,
}: {
  settings: ContextSettings
  onBudget: (budget: number | null) => void
}) {
  const preset = PRESETS.find((p) => p === settings.budget)
  const [custom, setCustom] = useState(preset === undefined)
  const [text, setText] = useState(k(settings.budget))
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Context Budget"
        value={custom ? "custom" : String(settings.budget)}
        onValueChange={(value) => {
          if (!value) return
          if (value === "custom") return setCustom(true)
          setCustom(false)
          onBudget(Number(value) === PRESETS[0] ? null : Number(value))
        }}
      >
        {PRESETS.map((budget, i) => (
          <ToggleGroupItem
            key={budget}
            value={String(budget)}
            className="whitespace-nowrap px-3"
          >
            {k(budget)}
            {i === 0 && " · default"}
          </ToggleGroupItem>
        ))}
        <ToggleGroupItem value="custom" className="whitespace-nowrap px-3">
          Custom…
        </ToggleGroupItem>
      </ToggleGroup>
      {custom && (
        <Input
          aria-label="Custom Context Budget"
          className="w-24 font-mono"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            const budget = typed(text)
            if (budget) onBudget(budget)
          }}
        />
      )}
    </div>
  )
}

function ModelRow({
  model,
  settings,
  onBudget,
}: {
  model: Model
  settings: ContextSettings
  onBudget: (budget: number | null) => void
}) {
  const own = settings.models.find(
    (m) => m.providerId === model.providerId && m.modelId === model.id
  )?.budget
  const at = compactsAt(settings.budget, model.window, own)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(k(at))
  const tooLarge = (budget: number) =>
    model.window !== undefined && budget > model.window
  const entered = typed(text)
  return (
    <li
      data-model-budget={`${model.providerId}/${model.id}`}
      className="flex flex-wrap items-center gap-3 border-t border-border py-2 text-small"
    >
      <span className="min-w-0 flex-1 truncate">{model.name}</span>
      <span className="font-mono text-muted-foreground">
        {model.window !== undefined ? `${k(model.window)} window` : ""}
      </span>
      {editing ? (
        <>
          <Input
            aria-label={`${model.name}'s Context Budget`}
            className="w-20 font-mono"
            value={text}
            autoFocus
            onChange={(event) => setText(event.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={!entered || tooLarge(entered)}
            title={
              entered && tooLarge(entered)
                ? `More than its ${k(model.window!)} window`
                : undefined
            }
            onClick={() => {
              setEditing(false)
              if (entered) onBudget(entered)
            }}
          >
            Save
          </Button>
        </>
      ) : (
        <>
          <span className="whitespace-nowrap text-right font-mono">
            compacts at {k(at)}
            {own !== undefined && <span className="text-straw"> · own</span>}
          </span>
          {own !== undefined ? (
            <Button size="sm" variant="ghost" onClick={() => onBudget(null)}>
              Reset
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Override
            </Button>
          )}
        </>
      )}
    </li>
  )
}

function Row({
  title,
  titleId,
  says,
  action,
}: {
  title: string
  titleId?: string
  says: string
  action: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6 last:border-b-0 last:pb-0">
      <div className="flex min-w-0 max-w-dialog flex-col gap-1">
        <p id={titleId} className="text-body font-medium text-foreground">
          {title}
        </p>
        <p className="text-small text-muted-foreground">{says}</p>
      </div>
      {action}
    </div>
  )
}
