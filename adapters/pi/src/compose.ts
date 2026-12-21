import { join } from "node:path"

import { createPiAuth } from "./auth.ts"
import { piPaths, prepare } from "./launch.ts"
import { PiRuntime, type PiRuntimeOptions } from "./runtime.ts"

export type AdapterOptions = Omit<PiRuntimeOptions, "accounts">

/** Compose Session RPC and the short-lived Accounts SDK children. */
export function createPiRuntime(options: AdapterOptions) {
  const stateDir = join(options.stateDir, "pi")
  const paths = piPaths(stateDir)
  prepare(paths, options.localModel)
  const auth = createPiAuth({
    runner: options.runner,
    node: options.node,
    environment: options.environment,
    agentDir: paths.agentDir,
    refreshSessions: () => runtime.refreshModels(),
  })
  const runtime: PiRuntime = new (class extends PiRuntime {
    override async close() {
      const [exits] = await Promise.all([super.close(), auth.close()])
      return exits
    }
  })({
    ...options,
    stateDir,
    accounts: {
      ...auth,
      usableBy: (sessionId) => runtime.availableProviders(sessionId),
    },
  })
  return runtime
}
