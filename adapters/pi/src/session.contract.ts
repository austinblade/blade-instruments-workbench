import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { agentRuntimeContract } from "@workbench/agent-runtime/contract"
import type { ProcessExit, ProcessRunner } from "@workbench/sandbox"

import { PiRuntime, type PiAccounts } from "./index.ts"
import { frame } from "./jsonl.ts"
import type { Rec } from "./stand-in/fixtures.ts"
import { replay } from "./stand-in/replay.ts"
import type { Script } from "./stand-in/script.ts"

const unavailable = () => {
  throw new Error("Session-only contract harness")
}
const accounts: PiAccounts = {
  providers: unavailable,
  signIn: unavailable,
  signOut: unavailable,
  usableBy: unavailable,
}

agentRuntimeContract("PiRuntime", async () => {
  const root = mkdtempSync(join(tmpdir(), "workbench-pi-contract-"))
  const queue: Script[] = []
  const runner: ProcessRunner = {
    start() {
      const reply = replay(randomUUID(), () => queue.shift())
      const listeners = new Set<(chunk: Uint8Array) => void>()
      const exit = { code: 0, signal: null }
      const { promise: exited, resolve } = Promise.withResolvers<ProcessExit>()
      return {
        pid: undefined,
        onStdout(listener) {
          listeners.add(listener)
          return () => void listeners.delete(listener)
        },
        onStderr: () => () => {},
        write(chunk) {
          const command = JSON.parse(chunk.toString()) as Rec
          // A fast child can deliver a response and an entire Run in one chunk.
          const bytes = Buffer.from(reply(command).map(frame).join(""))
          queueMicrotask(() => {
            for (const listener of listeners) listener(bytes)
          })
        },
        exited,
        stop() {
          resolve(exit)
          return exited
        },
      }
    },
  }
  const runtime = new PiRuntime({
    runner,
    accounts,
    stateDir: join(root, "state"),
    environment: { HOME: root },
  })
  return {
    runtime,
    directory: root,
    willReply: (reply) => void queue.push({ reply }),
    willKeepWorking: () => void queue.push({ keepWorking: true }),
    provider: "unused",
    apiKey: "unused",
    async dispose() {
      await runtime.close()
      rmSync(root, { recursive: true, force: true })
    },
  }
})
