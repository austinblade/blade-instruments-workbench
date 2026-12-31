import { branchChild, type Branch } from "./branch.ts"
import { within } from "./child.ts"
import { bridgeExtension } from "./claude-code.ts"
import type {
  RuntimeAgent,
  SandboxSite,
  RuntimeSessionTools,
  RuntimeSkill,
} from "@workbench/agent-runtime"
import type { ProcessRunner } from "@workbench/sandbox"

import {
  credentialsOf,
  environment,
  piArgs,
  piPaths,
  prepare,
  rpcEntry,
  runtimePaths,
  type LocalModel,
} from "./launch.ts"
import {
  RpcConnection,
  type ConnectionOptions,
  type Direction,
  type PiRecord,
} from "./rpc.ts"

import { extensionsWithTools, registerTools } from "./tool-wire.ts"

const START_TIMEOUT_MS = 30_000

/** How each pi child starts, and what sees it. */
export type ChildOptions = {
  /** Starts every pi child. */
  runner: ProcessRunner
  /**
   * The adapter's own folder in the Host's State Dir. pi's private agent
   * dir and its Sessions live in it, and nowhere else.
   */
  stateDir: string
  /** A model server on this machine for the Agent to use. */
  localModel?: LocalModel
  /** Whose variables the allowlist picks from: the Host's by default. */
  environment?: Record<string, string | undefined>
  /** The Node that runs pi: the Host's own by default. */
  node?: string
  /** What runs as pi: the pinned package's RPC entry by default. */
  entry?: string
  /** How long a child may take to answer its first command. */
  startTimeoutMs?: number
  /** Where what's dropped, refused or wrong is said. */
  log?: (line: string) => void
  /**
   * More pi extensions each child loads, as absolute paths: the workbench's
   * own, never a Project's (adr/0004).
   */
  extensions?: readonly string[]
  /** Sees every line each child's stream carries, both ways. */
  tap?: (direction: Direction, line: string) => void
}

/** What a starting child says before it has a Session to say it of. */
export type ChildListener = Pick<ConnectionOptions, "hear" | "accepted">

/** What a child says, said of its Session once it has one. */
export function childListener<S>(
  kept: () => S | undefined,
  said: {
    hear(session: S, record: PiRecord): void
    /** pi started the Prompt it was sent. */
    started(session: S): void
  }
): ChildListener {
  return {
    hear: (record) => {
      const session = kept()
      if (session) said.hear(session, record)
    },
    accepted: (response) => {
      const session = kept()
      if (
        session &&
        response.command === "prompt" &&
        response.data.disposition === "started"
      )
        said.started(session)
    },
  }
}

/**
 * Start one `pi --mode rpc` child working in `directory`, through the
 * Process Runner (adr/0008), and wait for it to say its Session's id. With
 * `sessionId`, pi resumes that Session, or starts it under that id if it
 * never wrote it (adr/0010). Its Agent is offered `skills`, and no
 * others, and is `agent`, if given. `opening` holds it until it answers, so closing the runtime
 * meanwhile stops it too.
 */
export async function startChild(
  options: ChildOptions,
  directory: string,
  listener: ChildListener,
  {
    sessionId,
    skills,
    opening,
    branch,
    tools,
    agent,
    reaches,
  }: {
    sessionId?: string
    skills: readonly RuntimeSkill[]
    opening: Set<RpcConnection>
    branch?: Branch
    tools?: RuntimeSessionTools
    agent?: RuntimeAgent
    /** The Sites it may reach (sites.ts), for a sandboxed Runner. */
    reaches: readonly SandboxSite[]
  }
) {
  const paths = piPaths(options.stateDir)
  const from = options.environment ?? process.env
  const claude = prepare(paths, options.localModel, from)
  const node = options.node ?? process.execPath
  const entry = options.entry ?? rpcEntry()
  const child = options.runner.start({
    project: directory,
    purpose: "agent",
    command: node,
    args: piArgs(entry, {
      localModel: options.localModel,
      sessionId,
      extensions: [
        ...(claude ? [bridgeExtension()] : []),
        ...(extensionsWithTools(options.extensions, tools) ?? []),
      ],
      skills,
      agent,
      agentTools: tools?.tools.map((tool) => tool.name),
    }),
    cwd: directory,
    env: environment(from, paths),
    needs: runtimePaths({ node, entry, skills, paths, claude }),
    reaches,
    credentials: credentialsOf(paths, claude),
  })
  const connection = new RpcConnection(child, {
    hear: (record) => listener.hear(record),
    accepted: (response) => listener.accepted?.(response),
    log: options.log ?? (() => {}),
    tap: options.tap,
  })
  opening.add(connection)
  try {
    const state = await within(
      connection.send({ type: "get_state" }),
      options.startTimeoutMs ?? START_TIMEOUT_MS,
      "pi didn't answer in time"
    )
    if (state.command !== "get_state") throw new Error("pi answered oddly")
    const id = branch
      ? await within(
          branchChild(connection, branch),
          options.startTimeoutMs ?? START_TIMEOUT_MS,
          "pi didn't branch in time"
        )
      : state.data.sessionId
    await within(
      registerTools(connection, tools),
      options.startTimeoutMs ?? START_TIMEOUT_MS,
      "pi didn't register Workbench tools in time"
    )
    return { connection, id }
  } catch (error) {
    await connection.stop(1_000)
    throw new Error(`pi didn't start: ${(error as Error).message}`, {
      cause: error,
    })
  } finally {
    opening.delete(connection)
  }
}
