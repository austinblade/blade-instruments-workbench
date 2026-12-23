// `pnpm test`: the catalogue's check, then every Vitest project, then the
// count (adr/0006). Fails fast on the check, which is quick; `--catalogue`
// runs only the check, for `pnpm checks` and the commit hook. The count is
// Vitest's own: each Scenario a Seam should run is found in its results,
// passed or failed, and one that didn't run fails the build too.
//
// `--project <name>`, as Vitest takes it (`!name` leaves one out), runs
// only some projects, and counts only their Seams: CI runs `@desktop` on
// macOS, where Desktop ships (adr/0011), and the rest on Linux.

import { readFileSync, readdirSync, rmSync } from "node:fs"
import { join, relative } from "node:path"
import { spawnSync } from "node:child_process"

const ROOT = join(import.meta.dirname, "..")
const SEAMS = ["host", "web", "desktop"]
const TAGS = new Set([...SEAMS, "pending"])
const ISSUE = /^issue-\d+$/
const RESULTS = join(ROOT, ".vitest", "results.json")
/** Which runner file proves which Seam. */
const RUNNERS = {
  host: "apps/host/test/features.spec.ts",
  web: "apps/web/test/features.spec.ts",
  desktop: "apps/desktop/test/features.spec.ts",
}

/** Every `.feature` file under `dir`. */
function featureFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return featureFiles(path)
    return entry.name.endsWith(".feature") ? [path] : []
  })
}

/** `lines` with each doc string's blank, so none is read as Gherkin. */
function withoutDocStrings(lines) {
  let inside = false
  return lines.map((text) => {
    const fence = /^\s*("""|```)/.test(text)
    if (fence) inside = !inside
    return fence || inside ? "" : text
  })
}

/**
 * A Feature's Rules and Scenarios, with each Scenario's tags. Enough of
 * Gherkin for the check: tags sit on the lines before what they tag, a
 * Scenario Outline runs once per row of its Examples, and a doc string is
 * a step's text, whatever its lines start with.
 */
function parse(path) {
  const rules = []
  const scenarios = []
  let tags = []
  let feature = ""
  let rule
  let scenario // the Scenario whose steps are being read
  let examples // the Outline whose Examples are being read
  withoutDocStrings(readFileSync(path, "utf8").split("\n")).forEach(
    (text, i) => {
      const line = text.trim()
      const at = `${relative(ROOT, path)}:${i + 1}`
      if (line.startsWith("@")) {
        tags.push(...line.split(/\s+/).map((t) => t.slice(1)))
      } else if (line.startsWith("Rule:")) {
        rule = { name: line.slice(5).trim(), at, scenarios: 0, tags }
        rules.push(rule)
        tags = []
        scenario = undefined
      } else if (/^Scenario( Outline)?:/.test(line)) {
        if (rule) rule.scenarios++
        const name = line.slice(line.indexOf(":") + 1).trim()
        scenario = { feature, name, at, tags, runs: 1, steps: 0 }
        scenarios.push(scenario)
        tags = []
      } else if (/^(Given|When|Then|And|But|\*)\s/.test(line) && scenario) {
        scenario.steps++
      } else if (line.startsWith("Examples:")) {
        examples = scenarios.at(-1)
        examples.runs = -1 // the header row is not a run
        tags = []
      } else if (line.startsWith("|") && examples) {
        examples.runs++
      } else if (line.startsWith("Feature:")) {
        feature = line.slice(8).trim()
        tags = []
      } else if (line.startsWith("Background:")) {
        tags = []
        scenario = undefined
      }
      // Its table ends at the first line of anything else.
      if (line && !/^(\||#|Examples:)/.test(line)) examples = undefined
    }
  )
  return { rules, scenarios }
}

/** What's wrong with one Scenario's tags, if anything. */
function tagProblems(scenario) {
  const problems = []
  const seams = scenario.tags.filter((t) => SEAMS.includes(t))
  if (seams.length !== 1)
    problems.push(
      `"${scenario.name}" needs exactly one Seam tag, @host, @web or @desktop; it has ${seams.length}`
    )
  for (const tag of scenario.tags)
    if (!TAGS.has(tag) && !ISSUE.test(tag))
      problems.push(
        `unknown tag @${tag}; a Scenario takes @host, @web or @desktop, and @pending with its @issue-<n>`
      )
  const issues = scenario.tags.filter((t) => ISSUE.test(t)).length
  const pending = scenario.tags.includes("pending")
  if (pending && issues !== 1)
    problems.push(
      `"${scenario.name}" is @pending, so it needs the @issue-<n> of the issue that builds it; it has ${issues}`
    )
  if (!pending && issues > 0)
    problems.push(
      `"${scenario.name}" runs, so its @issue-<n> comes off with @pending`
    )
  return problems.map((p) => `${scenario.at}: ${p}`)
}

// ---- The check: every Scenario at one Seam, every Rule shown, every
// Pending Scenario owned by one issue.

const problems = []
const scenarios = []
for (const path of featureFiles(join(ROOT, "features"))) {
  const feature = parse(path)
  for (const rule of feature.rules) {
    if (rule.scenarios === 0)
      problems.push(
        `${rule.at}: Rule "${rule.name}" has no Scenario; give it one to three examples`
      )
    if (rule.tags.length > 0)
      problems.push(`${rule.at}: tag the Scenarios, not the Rule`)
  }
  for (const scenario of feature.scenarios) {
    problems.push(...tagProblems(scenario))
    const seam = scenario.tags.find((t) => SEAMS.includes(t))
    scenarios.push({ ...scenario, seam })
  }
}
if (problems.length > 0) {
  console.error(
    `The catalogue is incomplete (docs/adr/0006):\n  ${problems.join("\n  ")}`
  )
  process.exit(1)
}
if (process.argv.includes("--catalogue")) process.exit(0)

/** The `--project` filters given, as Vitest reads them. */
const PROJECTS = process.argv
  .slice(2)
  .flatMap((arg, i, args) =>
    arg === "--project"
      ? [args[i + 1]]
      : arg.startsWith("--project=")
        ? [arg.slice(10)]
        : []
  )
/** Whether the filters run `seam`'s project, which has the Seam's name. */
function selected(seam) {
  const include = PROJECTS.filter((p) => !p.startsWith("!"))
  if (PROJECTS.includes(`!${seam}`)) return false
  return include.length === 0 || include.includes(seam)
}
const COUNTED = SEAMS.filter(selected)

// ---- Every Vitest project, and each Seam counted from its results.

console.log("\n$ vitest run")
rmSync(RESULTS, { force: true })
const vitest = spawnSync(
  "pnpm",
  [
    "exec",
    "vitest",
    "run",
    "--reporter=default",
    "--reporter=json",
    `--outputFile.json=${relative(ROOT, RESULTS)}`,
    ...PROJECTS.map((p) => `--project=${p}`),
  ],
  { cwd: ROOT, stdio: "inherit" }
)
const ok = vitest.status === 0

/** The catalogue's Scenario that a test's ancestors name. */
function scenarioOf(titles) {
  const feature = titles
    .find((t) => t.startsWith("Feature:"))
    ?.slice(8)
    .trim()
  const title = titles.findLast((t) => t.startsWith("Scenario"))
  const name = title?.slice(title.indexOf(":") + 1).trim()
  return scenarios.find((s) => s.feature === feature && s.name === name)
}

/**
 * Each Seam's Scenario runs, passed or not, from Vitest's JSON report.
 * vitest-cucumber makes each step a test under its Scenario, and runs an
 * Outline once per Example under the same name, so a Scenario's tests are
 * cut into runs of its step count.
 */
function ran() {
  const runs = Object.fromEntries(SEAMS.map((seam) => [seam, []]))
  let report
  try {
    report = JSON.parse(readFileSync(RESULTS, "utf8"))
  } catch {
    return runs
  }
  for (const file of report.testResults) {
    const seam = SEAMS.find((s) => file.name.endsWith(RUNNERS[s]))
    if (!seam) continue
    const steps = new Map()
    for (const test of file.assertionResults) {
      const at = test.ancestorTitles.findIndex((t) => t.startsWith("Scenario"))
      if (at === -1) continue // not a step: the runner's own placeholder
      const key = test.ancestorTitles.slice(0, at + 1).join(" > ")
      steps.set(key, [...(steps.get(key) ?? []), test])
    }
    for (const [key, tests] of steps) {
      const size = scenarioOf(key.split(" > "))?.steps || tests.length
      for (let i = 0; i < tests.length; i += size)
        runs[seam].push(
          tests.slice(i, i + size).every((t) => t.status === "passed")
        )
    }
  }
  return runs
}

// ---- The count.

const results = ran()
const pending = scenarios.filter((s) => s.tags.includes("pending"))
let failing = !ok
const lines = COUNTED.map((seam) => {
  const expected = scenarios
    .filter((s) => s.seam === seam && !s.tags.includes("pending"))
    .reduce((n, s) => n + s.runs, 0)
  const outcomes = results[seam]
  const passed = outcomes.filter(Boolean).length
  const failed = outcomes.length - passed
  const unrun = expected - outcomes.length
  if (failed > 0 || unrun !== 0) failing = true
  return (
    `  @${seam}: ${passed} passed` +
    (failed ? `, ${failed} failed` : "") +
    (unrun > 0 ? `, ${unrun} not run` : "") +
    (unrun < 0 ? `, ${-unrun} more than the catalogue has` : "")
  )
})
const passed = COUNTED.reduce(
  (n, seam) => n + results[seam].filter(Boolean).length,
  0
)
console.log(`\nScenarios: ${passed} passed, ${pending.length} pending`)
const skipped = SEAMS.filter((seam) => !selected(seam))
if (skipped.length)
  console.log(`  (not run here: ${skipped.map((s) => `@${s}`).join(", ")})`)
console.log(lines.join("\n"))
for (const s of pending) console.log(`  pending  ${s.at}  ${s.name}`)
if (!ok) console.log("  and Vitest failed (see above)")
process.exit(failing ? 1 : 0)
