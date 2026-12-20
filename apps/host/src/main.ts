// The Host's entry point: run.ts owns process lifecycle, and runtime.ts
// picks the Adapter without exposing it to the contexts.
import { runHost } from "./run.ts"
import { runtimeFrom } from "./runtime.ts"

await runHost(runtimeFrom)
