import { globSync } from "node:fs"
import { relative } from "node:path"

import { test } from "vitest"

import { runFeature } from "./features.ts"
import { accountSteps } from "./steps/accounts.ts"
import { agentSteps } from "./steps/agents.ts"
import { attachmentSteps } from "./steps/attachments.ts"
import { attentionSteps } from "./steps/attention.ts"
import { browserSteps } from "./steps/browser.ts"
import { designBoardSteps } from "./steps/design-board.ts"
import { contextSteps } from "./steps/context.ts"
import { compactCommandSteps } from "./steps/compact-command.ts"
import { personsWordsSteps } from "./steps/persons-words.ts"
import { extensionSteps } from "./steps/extensions.ts"
import { frontDoorSteps } from "./steps/front-door.ts"
import { keepingSteps } from "./steps/keeping.ts"
import { listingSteps } from "./steps/listing.ts"
import { modelSteps } from "./steps/models.ts"
import { namingSteps } from "./steps/naming.ts"
import { projectSteps } from "./steps/projects.ts"
import { questionSteps } from "./steps/questions.ts"
import { reworkSteps } from "./steps/rework.ts"
import { sandboxSteps } from "./steps/sandbox.ts"
import { sessionSteps } from "./steps/sessions.ts"
import { skillSteps } from "./steps/skills.ts"
import { sourceControlSteps } from "./steps/source-control.ts"
import { steeringSteps } from "./steps/steering.ts"
import { subagentCompactionSteps } from "./steps/subagent-compaction.ts"
import { subagentListingSteps } from "./steps/subagent-listing.ts"
import { subagentWorktreeSteps } from "./steps/subagent-worktrees.ts"
import { subagentSteps } from "./steps/subagents.ts"
import { suggestingSteps } from "./steps/suggesting.ts"
import { terminalSteps } from "./steps/terminals.ts"
import { toolCallSteps } from "./steps/tool-calls.ts"
import { transcriptSteps } from "./steps/transcript.ts"
import { worktreeSteps } from "./steps/worktrees.ts"

/*
 * Every Feature in features/, found rather than listed, so a new one runs
 * without a line here. Each Feature's `@host` Scenarios run with every
 * area's steps; add an area's set to the list when it arrives.
 */
const ROOT = new URL("../../..", import.meta.url).pathname
const features = globSync("features/**/*.feature", { cwd: ROOT }).sort()

let any = false
for (const path of features)
  if (
    await runFeature(relative(process.cwd(), `${ROOT}${path}`), [
      sessionSteps,
      steeringSteps,
      accountSteps,
      modelSteps,
      keepingSteps,
      questionSteps,
      listingSteps,
      attentionSteps,
      transcriptSteps,
      toolCallSteps,
      attachmentSteps,
      projectSteps,
      skillSteps,
      agentSteps,
      subagentSteps,
      subagentWorktreeSteps,
      subagentListingSteps,
      frontDoorSteps,
      suggestingSteps,
      namingSteps,
      reworkSteps,
      sourceControlSteps,
      terminalSteps,
      extensionSteps,
      designBoardSteps,
      browserSteps,
      worktreeSteps,
      contextSteps,
      personsWordsSteps,
      compactCommandSteps,
      subagentCompactionSteps,
      sandboxSteps,
    ])
  )
    any = true

// Vitest fails a file with no tests, but a catalogue with no `@host`
// Scenario yet is not a failure.
if (!any) test.skip("no @host Scenario in the catalogue yet", () => {})
