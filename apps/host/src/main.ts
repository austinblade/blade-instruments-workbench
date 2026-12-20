// The Host's entry point. Runs as TypeScript source on Node 24, or on
// Electron's binary with ELECTRON_RUN_AS_NODE=1 (adr/0002).
//
//   WORKBENCH_HOST_PORT  the port on 127.0.0.1; 0 (the default) takes a free one
//   WORKBENCH_WEB_DIR    the built Workbench; apps/web/dist/client by default
//   WORKBENCH_STATE_DIR  the State Dir; the OS's app-data folder by default
//
// Prints one JSON line once it is serving, so whoever started it knows
// where: {"listening":"http://127.0.0.1:<port>","workbench":"<paired url>"}.
//
// Phase 1 runs on the Fake Runtime, with a canned reply: pi arrives in
// Phase 2 (docs/plan.md).
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"

import { FakeRuntime } from "@workbench/agent-runtime/fake"

import { startHost } from "./start.ts"
import { stateDirFrom } from "./state-dir.ts"

const runtime = new FakeRuntime({
  wordDelay: 40,
  reply: () => [
    "This Host runs on the Fake Runtime, so this is a canned reply: no Agent read your Prompt.",
    { tool: "read", target: "README.md", output: "# The project's README" },
    "A real Agent arrives with pi, in Phase 2.",
  ],
})

const host = await startHost({
  stateDir: stateDirFrom(),
  home: homedir(),
  runtime,
  webDir:
    process.env.WORKBENCH_WEB_DIR ??
    fileURLToPath(new URL("../../web/dist/client", import.meta.url)),
  port: Number(process.env.WORKBENCH_HOST_PORT ?? 0),
})
console.log(
  JSON.stringify({ listening: host.origin, workbench: host.workbenchUrl })
)

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => void host.close().then(() => process.exit(0)))
