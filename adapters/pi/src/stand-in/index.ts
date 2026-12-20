// The stand-in pi, for tests: where it is, and how to script it. Its
// fidelity is in fixtures.ts: real pi's records, replayed.
import { fileURLToPath } from "node:url"

import { piPaths } from "../launch.ts"
import { enqueue, launches } from "./script.ts"

export type { Launch } from "./script.ts"

/** The stand-in's entry: what the adapter runs instead of pi's. */
export const STAND_IN_ENTRY = fileURLToPath(
  new URL("./main.ts", import.meta.url)
)

/** Script the stand-ins of an adapter given `stateDir`. */
export function standIn(stateDir: string) {
  const { agentDir } = piPaths(stateDir)
  return {
    /** The model answers the next Prompt with `text`, and the Run settles. */
    willReply: (text: string) => enqueue(agentDir, { reply: text }),
    /** The model keeps working on the next Prompt until it is stopped. */
    willKeepWorking: () => enqueue(agentDir, { keepWorking: true }),
    /** How each stand-in was started, as it saw it. */
    launches: () => launches(agentDir),
  }
}
