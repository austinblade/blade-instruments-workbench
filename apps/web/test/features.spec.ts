import { test } from "vitest"

import { runFeature } from "./features"
import { accountSteps } from "./steps/accounts"
import { agentSteps } from "./steps/agents"
import { attachmentSteps } from "./steps/attachments"
import { attentionSteps } from "./steps/attention"
import { browserSteps } from "./steps/browser"
import { canvasSteps } from "./steps/canvas"
import { designBoardSteps } from "./steps/design-board"
import { contextSteps } from "./steps/context"
import { discardSteps } from "./steps/discard"
import { extensionSteps } from "./steps/extensions"
import { viewerEditingSteps } from "./steps/viewer-editing"
import { viewerTabsSteps } from "./steps/viewer-tabs"
import { frontDoorSteps } from "./steps/front-door"
import { keyboardSearchSteps } from "./steps/keyboard-search"
import { listingSteps } from "./steps/listing"
import { modelSteps } from "./steps/models"
import { namingSteps } from "./steps/naming"
import { questionSteps } from "./steps/questions"
import { recallSteps } from "./steps/recall"
import { reworkSteps } from "./steps/rework"
import { sandboxSteps } from "./steps/sandbox"
import { sessionSteps } from "./steps/sessions"
import { skillSteps } from "./steps/skills"
import { sourceControlSteps } from "./steps/source-control"
import { steeringSteps } from "./steps/steering"
import { subagentSteps } from "./steps/subagents"
import { subagentCanvasSteps } from "./steps/subagents-canvas"
import { suggestingSteps } from "./steps/suggesting"
import { terminalSteps } from "./steps/terminals"
import { toolCallSteps } from "./steps/tool-calls"
import { transcriptSteps } from "./steps/transcript"
import { updateSteps } from "./steps/updates"
import { worktreeSteps } from "./steps/worktrees"

/*
 * Every Feature in features/, found rather than listed, so a new one runs
 * without a line here. Each Feature's `@web` Scenarios run with every
 * area's steps; add an area's set to the list when it arrives.
 */
const features = Object.keys(import.meta.glob("/features/**/*.feature")).sort()

let any = false
for (const path of features)
  if (
    await runFeature(path, [
      // First: a few of its steps are more particular than others'.
      transcriptSteps,
      toolCallSteps,
      sessionSteps,
      steeringSteps,
      accountSteps,
      modelSteps,
      questionSteps,
      listingSteps,
      attentionSteps,
      attachmentSteps,
      skillSteps,
      agentSteps,
      suggestingSteps,
      namingSteps,
      recallSteps,
      frontDoorSteps,
      reworkSteps,
      keyboardSearchSteps,
      canvasSteps,
      contextSteps,
      sourceControlSteps,
      discardSteps,
      terminalSteps,
      extensionSteps,
      viewerEditingSteps,
      viewerTabsSteps,
      designBoardSteps,
      browserSteps,
      updateSteps,
      worktreeSteps,
      sandboxSteps,
      // Last: a few of its steps are less particular than others'.
      subagentSteps,
      subagentCanvasSteps,
    ])
  )
    any = true

// Vitest fails a file with no tests, but a catalogue with no `@web`
// Scenario yet is not a failure.
if (!any) test.skip("no @web Scenario in the catalogue yet", () => {})
