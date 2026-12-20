import { readFileSync } from "node:fs"

/*
 * The transcripts the stand-in replays: real pi's RPC streams, captured by
 * the adapter smoke (see README) from the pinned pi and a local fake model,
 * one file per scenario in adapters/pi/fixtures/. Each line is one record
 * and which side wrote it.
 */

export type Rec = { type: string; id?: string; [key: string]: unknown }
export type Line = { from: "adapter" | "pi"; record: Rec }

export const SCENARIOS = [
  "start",
  "reply",
  "tool",
  "stop",
  "steer",
  "unsteer",
  "model",
  "ask",
] as const
export type Scenario = (typeof SCENARIOS)[number]

export const fixtureFile = (scenario: Scenario) =>
  new URL(`../../fixtures/${scenario}.jsonl`, import.meta.url)

export function fixture(scenario: Scenario): Line[] {
  return readFileSync(fixtureFile(scenario), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Line)
}

/** The index of the first line after `from` that `match`es, or -1. */
export function indexOf(
  lines: Line[],
  match: (line: Line) => boolean,
  from = 0
) {
  const i = lines.slice(from).findIndex(match)
  return i < 0 ? -1 : i + from
}

/** What pi wrote between two lines: after `from`, up to and with `to`. */
export const piBetween = (lines: Line[], from: number, to: number) =>
  lines
    .slice(from + 1, to + 1)
    .filter((l) => l.from === "pi")
    .map((l) => l.record)

/** `value` with every string equal to a key of `swaps` replaced. */
export function swap<T>(value: T, swaps: Map<string, string>): T {
  if (typeof value === "string") return (swaps.get(value) ?? value) as T
  if (Array.isArray(value)) return value.map((v) => swap(v, swaps)) as T
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, swap(v, swaps)])
    ) as T
  return value
}
