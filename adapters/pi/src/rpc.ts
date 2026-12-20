import type {
  JsonAgentSessionEvent,
  RpcCommand,
  RpcExtensionUIRequest,
  RpcExtensionUIResponse,
  RpcResponse,
} from "@earendil-works/pi-coding-agent"
import type { ProcessExit, RunningProcess } from "@workbench/sandbox"

import { LineSplitter, frame } from "./jsonl.ts"

/*
 * One pi child's RPC stream (pi's docs/rpc.md): commands out, each with an
 * id its response repeats; responses, session events and extension UI
 * requests in. Only this file and translate.ts read pi's records.
 */

/** What pi writes that isn't a response: what its session did, or asks. */
export type PiRecord =
  | JsonAgentSessionEvent
  | RpcExtensionUIRequest
  | {
      type: "extension_error"
      extensionPath: string
      event: string
      error: string
    }

/** A command, without the id this connection gives it. */
export type Command = RpcCommand extends infer C
  ? C extends RpcCommand
    ? Omit<C, "id">
    : never
  : never

type Success = Extract<RpcResponse, { success: true }>

/** Which way a line went, for a tap that records the stream. */
export type Direction = "to-pi" | "from-pi"

export type ConnectionOptions = {
  /** Every record pi writes that isn't a response. */
  hear(record: PiRecord): void
  log(line: string): void
  /** Observe responses in wire order, before subsequent events in the same chunk. */
  accepted?(response: Success): void
  /** Sees every line, both ways, as it crosses: the smoke's recorder. */
  tap?: (direction: Direction, line: string) => void
}

/** The last stderr pi wrote, kept to explain a failure. */
const STDERR_KEPT = 4_000

export class RpcConnection {
  private readonly pending = new Map<
    string,
    { resolve(response: Success): void; reject(error: Error): void }
  >()
  private readonly lines = new LineSplitter()
  private ids = 0
  private stderr = ""
  private gone: Error | undefined
  readonly exited: Promise<ProcessExit>

  private readonly child: RunningProcess
  private readonly options: ConnectionOptions

  constructor(child: RunningProcess, options: ConnectionOptions) {
    this.child = child
    this.options = options
    child.onStdout((chunk) => {
      for (const line of this.lines.push(chunk)) this.read(line)
    })
    child.onStderr((chunk) => {
      this.stderr = (this.stderr + Buffer.from(chunk).toString("utf8")).slice(
        -STDERR_KEPT
      )
    })
    this.exited = child.exited.then((exit) => {
      this.gone = new Error(
        `pi exited (${exit.signal ?? `code ${exit.code}`})${this.stderr ? `: ${this.stderr.trim()}` : ""}`
      )
      for (const { reject } of this.pending.values()) reject(this.gone)
      this.pending.clear()
      return exit
    })
  }

  get pid() {
    return this.child.pid
  }

  /** What pi last wrote to stderr: diagnostics, never protocol. */
  get diagnostics() {
    return this.stderr.trim()
  }

  /** Send a command; resolves with its response, rejects if pi refused it. */
  send(command: Command): Promise<Success> {
    if (this.gone) return Promise.reject(this.gone)
    const id = `wb-${++this.ids}`
    return new Promise<Success>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try {
        this.write({ ...command, id })
      } catch (error) {
        this.pending.delete(id)
        reject(error)
      }
    })
  }

  /** Answer an extension's dialog. */
  answer(response: RpcExtensionUIResponse) {
    if (!this.gone) this.write(response)
  }

  /** Close pi's stdin and wait for it to exit (adr/0008). */
  stop(graceMs?: number) {
    return this.child.stop({ graceMs })
  }

  private write(record: object) {
    const line = frame(record)
    this.options.tap?.("to-pi", line.slice(0, -1))
    this.child.write(line)
  }

  private read(line: string) {
    if (!line.trim()) return
    this.options.tap?.("from-pi", line)
    let record: unknown
    try {
      record = JSON.parse(line)
    } catch {
      this.options.log(`pi wrote a line that isn't JSON: ${line.slice(0, 200)}`)
      return
    }
    if (!record || typeof record !== "object" || !("type" in record)) {
      this.options.log("pi wrote a JSONL record without a type")
      return
    }
    if (record.type === "response") this.respond(record as RpcResponse)
    else this.options.hear(record as PiRecord)
  }

  private respond(response: RpcResponse) {
    const waiting = response.id ? this.pending.get(response.id) : undefined
    if (!waiting) {
      if (!response.success)
        this.options.log(`pi refused a command: ${response.error}`)
      return
    }
    this.pending.delete(response.id!)
    if (response.success) {
      waiting.resolve(response)
      this.options.accepted?.(response)
    } else
      waiting.reject(
        new Error(`pi refused ${response.command}: ${response.error}`)
      )
  }
}
