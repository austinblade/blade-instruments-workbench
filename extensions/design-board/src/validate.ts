/*
 * What an Artboard must be for the board to draw it, and what each Tweak
 * can hold. A refusal's message is written for whoever sent the change,
 * often the Agent, so it can fix its call.
 */

import {
  DesignRefusal,
  type Artboard,
  type Tweak,
  type TweakValue,
} from "./design.ts"
import { TWEAK_KINDS } from "./manifest.ts"

/** An Artboard is at least this many pixels each way. */
const SMALLEST = 120

function checkFrame(artboard: Artboard) {
  for (const n of [artboard.x, artboard.y, artboard.width, artboard.height])
    if (typeof n !== "number" || !Number.isFinite(n))
      throw new DesignRefusal("an Artboard's position and size are numbers")
  if (artboard.width < SMALLEST || artboard.height < SMALLEST)
    throw new DesignRefusal(`an Artboard is at least ${SMALLEST}×${SMALLEST}`)
}

function checkTweak(tweak: Tweak, seen: Set<string>, artboard: string) {
  if (!/^[a-zA-Z][\w-]*$/.test(tweak.key ?? ""))
    throw new DesignRefusal(
      `a Tweak's key is a name like accentColor, not ${String(tweak.key)}`
    )
  if (seen.has(tweak.key))
    throw new DesignRefusal(`${artboard} has two Tweaks named ${tweak.key}`)
  seen.add(tweak.key)
  if (!(TWEAK_KINDS as readonly string[]).includes(tweak.kind))
    throw new DesignRefusal(
      `a Tweak's kind is one of ${TWEAK_KINDS.join(", ")}, not ${String(tweak.kind)}`
    )
  if (
    tweak.kind === "choice" &&
    !(Array.isArray(tweak.options) && tweak.options.length >= 2)
  )
    throw new DesignRefusal(
      `the choice Tweak ${tweak.key} needs two options or more`
    )
  tweakValue(tweak, tweak.default)
}

/** Refuse an Artboard no board could draw: no name or html, a bad frame, a Tweak it couldn't offer. */
export function checked(artboard: Artboard): Artboard {
  if (!artboard.id) throw new DesignRefusal("an Artboard needs an id")
  if (typeof artboard.name !== "string" || !artboard.name.trim())
    throw new DesignRefusal("an Artboard needs a name")
  if (typeof artboard.html !== "string" || !artboard.html.trim())
    throw new DesignRefusal(`${artboard.name} needs its html`)
  checkFrame(artboard)
  const seen = new Set<string>()
  for (const tweak of artboard.tweaks ?? [])
    checkTweak(tweak, seen, artboard.name)
  return artboard
}

const holds: Record<Tweak["kind"], (tweak: Tweak, value: unknown) => string> = {
  toggle: (tweak, value) =>
    typeof value === "boolean"
      ? ""
      : `the toggle Tweak ${tweak.key} is true or false`,
  number: (tweak, value) =>
    typeof value === "number" && Number.isFinite(value)
      ? ""
      : `the number Tweak ${tweak.key} takes a number`,
  choice: (tweak, value) =>
    tweak.kind === "choice" &&
    typeof value === "string" &&
    tweak.options.includes(value)
      ? ""
      : `the choice Tweak ${tweak.key} is one of ${tweak.kind === "choice" ? tweak.options.join(", ") : ""}`,
  color: (tweak, value) =>
    typeof value === "string"
      ? ""
      : `the color Tweak ${tweak.key} takes a string`,
  text: (tweak, value) =>
    typeof value === "string"
      ? ""
      : `the text Tweak ${tweak.key} takes a string`,
}

/** A value the Tweak can hold, or a refusal saying what it takes. */
export function tweakValue(tweak: Tweak, value: unknown): TweakValue {
  const why = holds[tweak.kind](tweak, value)
  if (why) throw new DesignRefusal(why)
  return value as TweakValue
}

/** Values whose Tweak is gone, or no longer takes them, are dropped when the Tweaks change. */
export function keptValues(
  artboard: Artboard
): Record<string, TweakValue> | undefined {
  if (!artboard.values) return undefined
  const kept: Record<string, TweakValue> = {}
  for (const [key, value] of Object.entries(artboard.values)) {
    const tweak = artboard.tweaks?.find((t) => t.key === key)
    if (!tweak) continue
    try {
      kept[key] = tweakValue(tweak, value)
    } catch {
      // The Tweak changed kind or options; it starts again at its default.
    }
  }
  return kept
}
