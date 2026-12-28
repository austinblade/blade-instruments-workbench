import { mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

import type { AgentRuntime, SignInAttempt } from "@workbench/agent-runtime"
import type { ProcessRunner, RunningProcess } from "@workbench/sandbox"

import {
  authFrame,
  authLines,
  type AuthInput,
  type AuthOutput,
  type AuthRequest,
  type AuthSuccess,
} from "./auth-wire.ts"

export type PiAuthOptions = {
  runner: ProcessRunner
  /** The same private agent directory (inside the State Dir) as the Sessions. */
  agentDir: string
  node?: string
  environment?: Readonly<Record<string, string | undefined>>
  /** Refresh idle Sessions now and arrange refresh on settlement for busy ones. */
  refreshSessions: () => void | Promise<void>
}

type Accounts = Pick<
  AgentRuntime,
  "providers" | "signIn" | "signOut" | "models"
> & {
  close(): Promise<void>
}

/** No Session project, diagnostics, or RPC tap is involved in Accounts. */
export function createPiAuth(options: PiAuthOptions): Accounts {
  const active = new Set<ReturnType<typeof exchange>>()
  const mutating = new Set<string>()
  let closed = false

  function begin(
    request: AuthRequest,
    hear?: (message: StatusMessage) => void
  ) {
    const provider =
      request.type === "providers" || request.type === "models"
        ? undefined
        : request.provider
    const busy = provider !== undefined && mutating.has(provider)
    const operation = exchange(
      () => {
        if (closed || busy) throw new Error()
        return start(options)
      },
      request,
      hear
    )
    active.add(operation)
    if (provider !== undefined && !busy) mutating.add(provider)
    const remove = () => {
      active.delete(operation)
      if (provider !== undefined && !busy) mutating.delete(provider)
    }
    void operation.finished.then(remove, remove)
    return operation
  }

  return {
    async close() {
      closed = true
      for (const operation of active) operation.cancel()
      await Promise.allSettled([...active].map(({ finished }) => finished))
    },
    async providers() {
      try {
        const { providers } = await begin({ type: "providers" }).finished
        if (!Array.isArray(providers)) throw new Error()
        return providers
      } catch {
        throw new Error("Could not list model providers.")
      }
    },
    async models() {
      try {
        const { models } = await begin({ type: "models" }).finished
        if (!Array.isArray(models)) throw new Error()
        return models
      } catch {
        throw new Error("Could not list models.")
      }
    },
    signIn(provider, request, step): SignInAttempt {
      let promptId: number | null = null
      const operation = begin(
        { type: "login", provider, request },
        (message) => {
          if (message.type === "manual") promptId = message.id
          else step(message.step)
        }
      )
      const finished = operation.finished
        .then(async () => {
          await options.refreshSessions()
          return operation.cancelled
            ? ("cancelled" as const)
            : ("signed_in" as const)
        })
        .catch(() => {
          if (operation.cancelled) return "cancelled" as const
          throw new Error("Could not sign in.")
        })
      return {
        answer(value) {
          if (promptId === null) return
          const id = promptId
          promptId = null
          operation.send({ type: "answer", id, value })
        },
        cancel: operation.cancel,
        finished,
      }
    },
    async signOut(provider) {
      try {
        await begin({ type: "logout", provider }).finished
        await options.refreshSessions()
      } catch {
        throw new Error("Could not sign out.")
      }
    },
  }
}

function start(options: PiAuthOptions): RunningProcess {
  const {
    agentDir,
    runner,
    node = process.execPath,
    environment = process.env,
  } = options
  const rel = relative(resolve(homedir(), ".pi"), agentDir)
  if (
    !isAbsolute(agentDir) ||
    !(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
  )
    throw new Error("A private agent directory is required.")
  const home = join(agentDir, "auth-home")
  mkdirSync(home, { mode: 0o700, recursive: true })
  const env: Record<string, string> = {
    HOME: home,
    PI_CODING_AGENT_DIR: agentDir,
    PI_OFFLINE: "1",
  }
  // No provider credentials, user config, shell startup, or Node preload flags.
  for (const name of ["ELECTRON_RUN_AS_NODE", "LANG", "LC_ALL", "LC_CTYPE"]) {
    const value = environment[name]
    if (value !== undefined) env[name] = value
  }
  return runner.start({
    project: agentDir,
    purpose: "sign-in",
    cwd: agentDir,
    command: node,
    args: [fileURLToPath(new URL("./auth-runner.ts", import.meta.url))],
    env,
  })
}

type StatusMessage = Extract<AuthOutput, { type: "step" | "manual" }>

function exchange(
  startChild: () => RunningProcess,
  request: AuthRequest,
  hear?: (message: StatusMessage) => void
) {
  const result = Promise.withResolvers<AuthSuccess>()
  const lines = authLines()
  let child: RunningProcess | undefined
  let stopping: Promise<unknown> | undefined
  let settled = false
  let cancelled = false
  // Give the SDK's file lock (up to 30 seconds) time to release before
  // the Process Runner has to terminate a child that ignored EOF.
  const stop = () =>
    child &&
    (stopping ??= Promise.resolve().then(() =>
      child?.stop({ graceMs: 35_000 })
    ))
  const finish = (message?: AuthSuccess) => {
    if (settled) return
    settled = true
    if (message) result.resolve(message)
    else result.reject(new Error("Sign-in process did not complete."))
  }
  const send = (input: AuthInput) => {
    if (settled || cancelled) return
    try {
      child?.write(authFrame(input))
    } catch {
      finish()
    }
  }
  function receive(bytes: Uint8Array) {
    if (settled) return
    try {
      for (const line of lines(bytes)) {
        const message = JSON.parse(line) as AuthOutput
        if (message.type === "success") return finish(message)
        if (message.type === "failure") return finish()
        if (
          !cancelled &&
          (message.type === "step" || message.type === "manual")
        )
          hear?.(message)
      }
    } catch {
      finish()
    }
  }
  const finished = Promise.resolve().then(async () => {
    if (cancelled) throw new Error("Sign-in cancelled.")
    const unsub: (() => void)[] = []
    // Provider UI can legitimately take several minutes; reads cannot hang forever.
    const deadline = setTimeout(
      () => finish(),
      request.type === "login" ? 20 * 60_000 : 30_000
    )
    try {
      child = startChild()
      void child.exited.then(
        () => finish(),
        () => finish()
      )
      unsub.push(
        child.onStdout(receive),
        child.onStderr(() => {})
      )
      send(request)
      return await result.promise
    } finally {
      clearTimeout(deadline)
      try {
        await stop()
      } finally {
        for (const off of unsub) off()
      }
    }
  })
  return {
    send,
    finished,
    get cancelled() {
      return cancelled
    },
    cancel() {
      if (settled || cancelled) return
      cancelled = true
      // Do not end the exchange until the child has settled SDK writes. A
      // successful mutation racing cancellation still needs a refresh.
      void stop()?.catch(() => finish())
    },
  }
}
