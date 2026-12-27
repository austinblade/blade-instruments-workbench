/*
 * The selected Artboard's Tweaks: one control per Tweak the Agent
 * declared, drawn here rather than in the page so every Design's controls
 * look and behave alike. A drag previews (a message to the frame) and its
 * release commits (an op), so a slider repaints live without a step per
 * pixel.
 */

import { RotateCcw, SlidersHorizontal } from "lucide-react"
import { useState } from "react"

import {
  tweakValues,
  type Artboard,
  type Tweak,
  type TweakValue,
} from "./design.ts"
import { CARD, FIELD, IconButton, cn } from "./ui.tsx"

export function TweaksPanel({
  artboard,
  onPreview,
  onCommit,
}: {
  readonly artboard: Artboard
  readonly onPreview: (values: Record<string, TweakValue> | undefined) => void
  readonly onCommit: (values: Record<string, TweakValue | null>) => void
}) {
  const values = tweakValues(artboard)
  const changed = Object.keys(artboard.values ?? {}).length > 0
  const reset = () =>
    onCommit(
      Object.fromEntries((artboard.tweaks ?? []).map((t) => [t.key, null]))
    )
  return (
    <section
      className={`${CARD} absolute right-4 bottom-4 z-10 flex w-64 flex-col`}
      aria-label="Tweaks"
      data-tweaks={artboard.id}
    >
      <header className="flex items-center gap-2 border-b border-rule py-1 pr-1 pl-3">
        <SlidersHorizontal className="size-3 text-graphite" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate text-xs font-medium">
          Tweaks · {artboard.name}
        </h2>
        <IconButton
          label="Reset Tweaks"
          title="Reset to defaults"
          disabled={!changed}
          onClick={reset}
        >
          <RotateCcw />
        </IconButton>
      </header>
      <div className="flex max-h-96 flex-col gap-3 overflow-auto p-3">
        {artboard.tweaks?.map((tweak) => (
          <TweakControl
            key={`${artboard.id}:${tweak.key}`}
            tweak={tweak}
            value={values[tweak.key]!}
            onPreview={(value) => onPreview({ ...values, [tweak.key]: value })}
            onCommit={(value) => {
              onCommit({ [tweak.key]: value })
              onPreview(undefined)
            }}
          />
        ))}
      </div>
    </section>
  )
}

type ControlProps = {
  readonly tweak: Tweak
  readonly value: TweakValue
  readonly onPreview: (value: TweakValue) => void
  readonly onCommit: (value: TweakValue) => void
}

const ROW = "flex flex-col gap-1 text-xs text-ink"

function TweakControl(props: ControlProps) {
  const { tweak, value, onCommit } = props
  const label = tweak.label ?? tweak.key
  switch (tweak.kind) {
    case "toggle":
      return (
        <label className="flex items-center justify-between gap-2 text-xs text-ink">
          {label}
          <input
            type="checkbox"
            role="switch"
            checked={value === true}
            onChange={(e) => onCommit(e.target.checked)}
            className="size-4 accent-ink"
          />
        </label>
      )
    case "choice":
      return (
        <ChoiceTweak
          tweak={tweak}
          label={label}
          value={String(value)}
          onCommit={onCommit}
        />
      )
    case "number":
      return <NumberTweak {...props} tweak={tweak} label={label} />
    case "color":
      return <ColorTweak {...props} tweak={tweak} label={label} />
    case "text":
      return (
        <TextTweak label={label} value={String(value)} onCommit={onCommit} />
      )
  }
}

function ChoiceTweak({
  tweak,
  label,
  value,
  onCommit,
}: {
  readonly tweak: Extract<Tweak, { kind: "choice" }>
  readonly label: string
  readonly value: string
  readonly onCommit: (value: string) => void
}) {
  return (
    <div className={ROW}>
      <span>{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex flex-wrap border border-rule"
      >
        {tweak.options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onCommit(option)}
            className="h-6 px-2 text-xs text-graphite hover:text-ink aria-pressed:bg-paper-well aria-pressed:text-ink"
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

function NumberTweak({
  tweak,
  label,
  value,
  onPreview,
  onCommit,
}: ControlProps & {
  readonly tweak: Extract<Tweak, { kind: "number" }>
  readonly label: string
}) {
  const [dragging, setDragging] = useState<number>()
  const shown = dragging ?? Number(value)
  const min = tweak.min ?? Math.min(0, tweak.default)
  const max = tweak.max ?? Math.max(100, tweak.default * 2)
  const commit = () => {
    if (dragging !== undefined) onCommit(dragging)
    setDragging(undefined)
  }
  return (
    <label className={ROW}>
      <span className="flex justify-between">
        {label}
        <span className="font-mono text-graphite">
          {shown}
          {tweak.unit ?? ""}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={tweak.step ?? (max - min > 10 ? 1 : 0.1)}
        value={shown}
        onChange={(e) => {
          setDragging(Number(e.target.value))
          onPreview(Number(e.target.value))
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="w-full accent-ink"
      />
    </label>
  )
}

/** A colour: its preset swatches, and a picker for anything else. */
function ColorTweak({
  tweak,
  label,
  value,
  onPreview,
  onCommit,
}: ControlProps & {
  readonly tweak: Extract<Tweak, { kind: "color" }>
  readonly label: string
}) {
  const [picking, setPicking] = useState<string>()
  return (
    <div className={ROW}>
      <span>{label}</span>
      <div className="flex flex-wrap items-center gap-1">
        {tweak.options?.map((option) => (
          <button
            key={option}
            type="button"
            aria-label={option}
            title={option}
            aria-pressed={value === option}
            className={cn(
              "size-6 border",
              value === option
                ? "border-ink outline outline-ink"
                : "border-rule"
            )}
            style={{ background: option }}
            onClick={() => onCommit(option)}
          />
        ))}
        <input
          type="color"
          aria-label={`${label}, any colour`}
          className="size-6 cursor-pointer border border-rule bg-paper p-0"
          value={toHex(picking ?? String(value))}
          onChange={(e) => {
            setPicking(e.target.value)
            onPreview(e.target.value)
          }}
          onBlur={() => {
            if (picking !== undefined && picking !== value) onCommit(picking)
            setPicking(undefined)
          }}
        />
      </div>
    </div>
  )
}

function TextTweak({
  label,
  value,
  onCommit,
}: {
  readonly label: string
  readonly value: string
  readonly onCommit: (value: string) => void
}) {
  const [draft, setDraft] = useState<string>()
  return (
    <label className={ROW}>
      {label}
      <input
        className={`${FIELD} text-xs`}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== undefined && draft !== value) onCommit(draft)
          setDraft(undefined)
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </label>
  )
}

/** `<input type=color>` takes only #rrggbb; anything else shows as black until picked. */
function toHex(value: string): string {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(value))
    return `#${[...value.slice(1)].map((c) => c + c).join("")}`
  return "#000000"
}
