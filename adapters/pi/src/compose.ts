import { join } from "node:path"

import { createPiAuth } from "./auth.ts"
import { createClaudeCode, withClaudeCode } from "./claude-code.ts"
import { piPaths, prepare } from "./launch.ts"
import { PiRuntime, type PiRuntimeOptions } from "./runtime.ts"

export type AdapterOptions = Omit<PiRuntimeOptions, "accounts">

/** Compose Session RPC and the short-lived Accounts SDK children. */
export function createPiRuntime(options: AdapterOptions) {
  const stateDir = join(options.stateDir, "pi")
  const paths = piPaths(stateDir)
  prepare(paths, options.localModel, options.environment)
  const refreshSessions = () => runtime.refreshModels()
  const pi = createPiAuth({
    runner: options.runner,
    node: options.node,
    environment: options.environment,
    agentDir: paths.agentDir,
    refreshSessions,
  })
  const claudeCode = createClaudeCode({
    runner: options.runner,
    agentDir: paths.agentDir,
    credentialsDir: paths.credentialsDir,
    environment: options.environment,
  })
  const runtime: PiRuntime = new (class extends PiRuntime {
    override async close() {
      const [exits] = await Promise.all([super.close(), pi.close()])
      return exits
    }
  })({
    ...options,
    stateDir,
    accounts: withClaudeCode(
      {
        ...pi,
        usableBy: (sessionId) => runtime.availableProviders(sessionId),
      },
      claudeCode,
      refreshSessions
    ),
  })
  return runtime
}
