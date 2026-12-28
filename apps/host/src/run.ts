// The composed Host as a process: what main.ts runs, given an Agent
// Runtime. Runs as TypeScript source on Node 24, or on Electron's binary
// with ELECTRON_RUN_AS_NODE=1 (adr/0002).
//
//   WORKBENCH_HOST_PORT  the port on 127.0.0.1; 0 (the default) takes a free one
//   WORKBENCH_WEB_DIR    the built Workbench; apps/web/dist/client by default
//   WORKBENCH_STATE_DIR  the State Dir; by default "Workbench" in the OS's
//                        app-data folder, or "Workbench Dev" from source
//   WORKBENCH_VERSION    the Version it reports; a fingerprint of its code by
//                        default. Desktop sets its own (adr/0001).
//   WORKBENCH_SANDBOX    auto (the default) sandboxes Agents when the pinned
//                        nono runs here; nono requires it; none turns it off
//   WORKBENCH_NONO       the pinned nono's path; where `pnpm nono` puts it
//                        by default (adr/0017)
//
// It claims the State Dir first, and refuses to start if a live Host holds
// it. Once it is serving it writes the Host Record and prints one JSON line,
// {"listening":"http://127.0.0.1:<port>"}: never the Pairing token, which
// would land in logs (Desktop keeps the Host's output in host.log). `pnpm
// pair` prints the paired URL when asked (pair.ts). It
// stops on SIGINT, SIGTERM or the Stop command, and takes its Host Record
// with it; never because a Client went (adr/0001).
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"

import type { AgentRuntime } from "@workbench/agent-runtime"
import { createProcessRunner } from "@workbench/processes-node"
import type { ProcessRunner } from "@workbench/sandbox"
import {
  claimStateDir,
  clearHostRecord,
  codeVersion,
  stateDirFrom,
  writeHostRecord,
} from "@workbench/local-host"

import { hostSandbox, sandboxFrom } from "./sandbox.ts"
import { startHost } from "./start.ts"

export async function runHost(
  makeRuntime: (
    stateDir: string,
    runner: ProcessRunner
  ) =>
    | (AgentRuntime & { close?(): Promise<unknown> })
    | Promise<AgentRuntime & { close?(): Promise<unknown> }>
) {
  const env = process.env
  const stateDir = stateDirFrom(env)
  const version = env.WORKBENCH_VERSION || codeVersion()
  const release = claimStateDir(stateDir, process.pid)
  process.once("exit", release)
  const home = homedir()
  const sandbox = hostSandbox(await sandboxFrom(env, stateDir), {
    stateDir,
    home,
  })
  // One Process Runner for the whole Host: the Agent's starts under nono.
  const runner = sandbox.runner(createProcessRunner())
  const runtime = await makeRuntime(stateDir, runner)
  const host = await startHost({
    stateDir,
    home,
    runtime,
    sandbox,
    runner,
    closeRuntime: async () => runtime.close?.(),
    webDir:
      env.WORKBENCH_WEB_DIR ??
      fileURLToPath(new URL("../../web/dist/client", import.meta.url)),
    port: Number(env.WORKBENCH_HOST_PORT ?? 0),
    version,
  })
  writeHostRecord(stateDir, { pid: process.pid, origin: host.origin, version })
  console.log(JSON.stringify({ listening: host.origin }))

  const exit = (code: number) => {
    clearHostRecord(stateDir, process.pid)
    process.exit(code)
  }
  const stopped = () => exit(0)
  const failed = (error: unknown) => {
    console.error("Failed to close the Host:", error)
    exit(1)
  }
  void host.stopped.then(stopped, failed)
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => void host.close().then(stopped, failed))
  return { host, stateDir }
}
