// The Host's entry point: the composed Host as a process (run.ts says how
// it is configured and how it stops).
//
// Phase 1 runs on the Fake Runtime, with a canned reply: pi arrives in
// Phase 2 (docs/plan.md).
import { FakeRuntime } from "@workbench/agent-runtime/fake"

import { runHost } from "./run.ts"

await runHost(
  () =>
    new FakeRuntime({
      wordDelay: 40,
      reply: () => [
        "This Host runs on the Fake Runtime, so this is a canned reply: no Agent read your Prompt.",
        { tool: "read", target: "README.md", output: "# The project's README" },
        "A real Agent arrives with pi, in Phase 2.",
      ],
    })
)
