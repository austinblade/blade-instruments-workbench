import { globSync } from "node:fs"
import { relative } from "node:path"

import { test } from "vitest"

import { runFeature } from "./features.ts"
import { attentionSteps } from "./steps/attention.ts"
import { browserSteps } from "./steps/browser.ts"
import { desktopSteps } from "./steps/desktop.ts"
import { skillSteps } from "./steps/skills.ts"
import { transcriptSteps } from "./steps/transcript.ts"
import { updateSteps } from "./steps/updates.ts"

/*
 * Every Feature in features/, found rather than listed, so a new one runs
 * without a line here. Each Feature's `@desktop` Scenarios run with every
 * area's steps; add an area's set to the list when it arrives.
 */
const ROOT = new URL("../../..", import.meta.url).pathname
const features = globSync("features/**/*.feature", { cwd: ROOT }).sort()

let any = false
for (const path of features)
  if (
    await runFeature(relative(process.cwd(), `${ROOT}${path}`), [
      desktopSteps,
      attentionSteps,
      transcriptSteps,
      skillSteps,
      updateSteps,
      browserSteps,
    ])
  )
    any = true

// Vitest fails a file with no tests, but a catalogue with no `@desktop`
// Scenario yet is not a failure.
if (!any) test.skip("no @desktop Scenario in the catalogue yet", () => {})
