import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber"

import { endWorld } from "./world.ts"

/*
 * The `@desktop` runner (adr/0006). Every Scenario a Feature tags
 * `@desktop`, and doesn't mark `@pending`, runs here: real Electron over a
 * real Host, as its own process, on the Fake Runtime. Its steps
 * come from test/steps/, shared by every Feature, so a Scenario needs no
 * code of its own. A step with no definition fails its Scenario: that is
 * the red a new Scenario starts from. Each Scenario has its own World
 * (world.ts), ended after it.
 */

/** Registers a set of step definitions with `define`. */
export type Steps = (define: Define) => void
export type Define = <P extends unknown[]>(
  patterns: string | string[],
  run: (...params: P) => unknown
) => void

const SEAM = "desktop"
const runs = (scenario: { tags: Set<string> }) =>
  scenario.tags.has(SEAM) && !scenario.tags.has("pending")
const KEYWORDS = ["Given", "When", "Then", "And", "But"] as const
const isOutline = (scenario: object) => "examples" in scenario

/** Run a Feature's `@desktop` Scenarios with `steps`; false if it has none. */
export async function runFeature(path: string, steps: Steps[]) {
  const feature = await loadFeature(path)
  const all = [...feature.scenarii, ...feature.rules.flatMap((r) => r.scenarii)]
  // A Feature with nothing to run here is another seam's, or not built yet.
  if (!all.some(runs)) return false
  describeFeature(
    feature,
    (f) => {
      f.AfterEachScenario(endWorld)
      f.defineSteps((keywords) => {
        // A step matches whatever its keyword, as Gherkin means it: the
        // keyword is for the reader. Each pattern is defined under all five
        // rather than as `Step`, which Scenario Outlines don't match.
        const define: Define = (patterns, run) => {
          for (const pattern of [patterns].flat())
            for (const keyword of KEYWORDS)
              keywords[keyword](
                pattern,
                async (_ctx: unknown, ...params: unknown[]) => {
                  await run(...(params as Parameters<typeof run>))
                }
              )
        }
        for (const set of steps) set(define)
      })
      // vitest-cucumber wants each Scenario it runs named; only those.
      if (feature.background) f.Background(() => {})
      for (const scenario of feature.scenarii.filter(runs))
        (isOutline(scenario) ? f.ScenarioOutline : f.Scenario)(
          scenario.description,
          () => {}
        )
      for (const rule of feature.rules)
        (rule.scenarii.some(runs) ? f.Rule : f.Rule.skip)(rule.name, (r) => {
          if (rule.background) r.RuleBackground(() => {})
          for (const scenario of rule.scenarii.filter(runs))
            (isOutline(scenario) ? r.RuleScenarioOutline : r.RuleScenario)(
              scenario.description,
              () => {}
            )
        })
    },
    // Not `includeTags: ["desktop"]`: it would skip every Rule, as none has
    // a tag of its own. Excluding the rest leaves the same Scenarios.
    { includeTags: [], excludeTags: ["host", "web", "pending"] }
  )
  return true
}
