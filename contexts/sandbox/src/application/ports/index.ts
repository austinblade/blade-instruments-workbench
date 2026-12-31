import type { SandboxSite } from "@workbench/host-api"

/*
 * The Process Runner (CONTEXT.md, adr/0008): the one way the Host starts a
 * process. Every start names its Project and its Purpose, so a sandboxed
 * Runner can choose a Sandbox Policy for it later without any caller
 * changing. The Runner owns its children's lifetime: it holds stdin's
 * write end, and stops a child by closing it.
 */

/** Why a process is started. A Sandbox Policy is chosen per Purpose. */
export type Purpose = "agent" | "sign-in" | "terminal" | "run" | "git"

/**
 * A start's Runtime Paths (CONTEXT.md): absolute paths it needs to run at
 * all, whatever its Policy. Its starter names them; a Runner never infers
 * them, and one without a sandbox ignores them.
 */
export type RuntimePaths = {
  read: readonly string[]
  write: readonly string[]
}

export type ProcessStart = {
  /** The Project it works for, as an absolute path. */
  project: string
  purpose: Purpose
  /** The executable, as an absolute path: never looked up on PATH. */
  command: string
  args: readonly string[]
  /** Its working folder, as an absolute path. */
  cwd: string
  /**
   * Its whole environment. It never inherits the Host's: the caller builds
   * it from an allowlist.
   */
  env: Readonly<Record<string, string>>
  /** What it needs to run, whatever its Policy. */
  needs?: RuntimePaths
  /**
   * The Sites an Agent was started to reach (CONTEXT.md): its providers'
   * and its local model's. A Runner without a sandbox ignores them.
   */
  reaches?: readonly SandboxSite[]
  /**
   * The Credentials it is given (CONTEXT.md: Stand-in Credential): a
   * sandboxed Runner gives it a stand-in for each, and a Runner without a
   * sandbox the Credential itself (adr/0018).
   */
  credentials?: readonly StartCredential[]
}

/**
 * A Credential the Host keeps, as a start is given it. The child finds it,
 * or its stand-in, in `env`.
 */
export type StartCredential = {
  /** The https origin it is sent to, such as `https://api.anthropic.com`. */
  origin: string
  /** The variable that holds it, or its stand-in. */
  env: string
  /**
   * The variable a sandboxed child is given the origin's address in, on
   * this machine, such as `ANTHROPIC_BASE_URL`. It ends in `_BASE_URL`.
   */
  baseUrlEnv: string
  /** The file the Host keeps it in, as an absolute path: read at each start. */
  file: string
  /** The header it is sent in, and its value, with `{}` where it goes. */
  header: { name: string; value: string }
  /** What a stand-in looks like, with `{}` where its random part goes. */
  standIn: string
}

/** How a process ended: its exit code, or the signal that ended it. */
export type ProcessExit = { code: number | null; signal: string | null }

export type Unsubscribe = () => void

/** A process the Runner started, as its starter sees it. */
export interface RunningProcess {
  readonly pid: number | undefined
  /** Write to its stdin. */
  write(chunk: string): void
  /** Hear what it writes to stdout, as bytes, in order. */
  onStdout(listener: (chunk: Uint8Array) => void): Unsubscribe
  /** Hear what it writes to stderr: diagnostics, never protocol. */
  onStderr(listener: (chunk: Uint8Array) => void): Unsubscribe
  /** Settles once it has exited, or failed to start. */
  readonly exited: Promise<ProcessExit>
  /**
   * Ask it to stop by closing its stdin, and wait until it exits. A child
   * that outlives `graceMs` is ended by the Runner as its Policy allows.
   */
  stop(options?: { graceMs?: number }): Promise<ProcessExit>
}

export type PtyStart = ProcessStart & {
  cols: number
  rows: number
}

/** An interactive pseudo-terminal process started by the Runner. */
export interface RunningPty {
  readonly pid: number
  /** Write keystrokes or bytes to the terminal. */
  write(data: string): void
  /** Change the terminal's column and row dimensions. */
  resize(cols: number, rows: number): void
  /** Hear output written by the terminal, in order. */
  onData(listener: (data: string) => void): Unsubscribe
  /** Settles once the terminal process has exited. */
  readonly exited: Promise<ProcessExit>
  /** Stop the terminal process and wait for it to exit. */
  stop(options?: { graceMs?: number }): Promise<ProcessExit>
}

export interface ProcessRunner {
  start(start: ProcessStart): RunningProcess
  startPty?(start: PtyStart): RunningPty
}
