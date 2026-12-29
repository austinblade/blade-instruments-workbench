import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { RuntimeModelProvider } from "@workbench/agent-runtime"
import { agentRuntimeContract } from "@workbench/agent-runtime/contract"
import type {
  ProcessExit,
  ProcessRunner,
  RunningProcess,
} from "@workbench/sandbox"

import type { AuthInput, AuthOutput } from "./auth-wire.ts"
import { createPiRuntime } from "./compose.ts"
import { frame } from "./jsonl.ts"
import { REFRESH_COMMAND, REFRESHED_ENTRY } from "./model-refresh.ts"
import { TITLING } from "./session-title.ts"
import { SUGGESTING } from "./suggested-prompt.ts"
import type { Rec } from "./stand-in/fixtures.ts"
import { replay } from "./stand-in/replay.ts"
import type { Script } from "./stand-in/script.ts"

const provider = "anthropic"
const apiKey = "fake-contract-key"

agentRuntimeContract("the composed pi adapter", async () => {
  const root = mkdtempSync(join(tmpdir(), "workbench-pi-contract-"))
  const queue: Script[] = []
  /** The last Session child started, which a Scenario's turn finishes. */
  let current: { finishTurn(reply: string): void } | undefined
  let signedIn: RuntimeModelProvider["signedIn"] = null
  /** The SKILL.md each Session's child was given by `--skill`. */
  const offered = new Map<string, string[]>()
  /** The hosts each Session's child was last started to reach. */
  const reaching = new Map<string, string[]>()
  /** Every Prompt's message, as pi was sent it. */
  const prompts: string[] = []
  /** The guesses the extension will say, in order. */
  const guesses: (string | null)[] = []
  /** The Titles the extension will say, in order. */
  const titles: (string | null)[] = []
  const auth = (input: AuthInput): AuthOutput[] => {
    switch (input.type) {
      case "providers":
        return [
          {
            type: "success",
            providers: [
              {
                id: provider,
                name: "Anthropic",
                methods: ["api_key", "browser"],
                popular: true,
                signedIn,
              },
            ],
          },
        ]
      case "login":
        if (
          input.request.method === "api_key" &&
          input.request.key === apiKey
        ) {
          signedIn = "api_key"
          return [{ type: "success" }]
        }
        if (input.request.method === "browser") {
          return [
            {
              type: "step",
              step: {
                kind: "open_page",
                url: "https://example.test/login",
                pasteCode: true,
              },
            },
          ]
        }
        return [{ type: "failure" }]
      case "logout":
        signedIn = null
        return [{ type: "success" }]
      case "models":
        return [
          {
            type: "success",
            models: signedIn
              ? [
                  {
                    providerId: provider,
                    id: "claude-opus-5-5",
                    name: "Claude Opus 5.5",
                    thinking: ["off", "minimal", "low", "medium", "high"],
                    images: true,
                  },
                ]
              : [],
          },
        ]
      case "answer":
        return [{ type: "failure" }]
    }
  }
  const runner: ProcessRunner = {
    start({ args, reaches }) {
      if (args[0]?.endsWith("/auth-runner.ts")) return child(auth)
      // Each child holds a snapshot, as the pinned package does. A refresh
      // uses the extension protocol, separate from the recorded Run events.
      let snapshot = signedIn
      // pi resumes the Session `--session-id` names, as the smoke proves.
      const resumed = args[args.indexOf("--session-id") + 1]
      const id = args.includes("--session-id") ? resumed! : randomUUID()
      reaching.set(id, reaches?.map((site) => site.host) ?? [])
      offered.set(
        id,
        args.flatMap((arg, at) => (arg === "--skill" ? [args[at + 1]!] : []))
      )
      const reply = replay(
        id,
        () => queue.shift(),
        (p, id) =>
          snapshot && p === provider && id === "claude-opus-5-5"
            ? ["off", "minimal", "low", "medium", "high"]
            : undefined
      )
      const rpc = child((command: Rec) => {
        const response = (data: object) => ({
          type: "response",
          command: command.type,
          id: command.id,
          success: true,
          data,
        })
        if (command.type === "get_commands") {
          return [
            response({
              commands: [
                { name: REFRESH_COMMAND, source: "extension" },
                { name: SUGGESTING.command, source: "extension" },
                { name: TITLING.command, source: "extension" },
              ],
            }),
          ]
        }
        if (
          command.type === "prompt" &&
          command.message === `/${REFRESH_COMMAND}`
        ) {
          snapshot = signedIn
          return [
            {
              type: "entry_appended",
              entry: { type: "custom", customType: REFRESHED_ENTRY },
            },
            response({ disposition: "handled" }),
          ]
        }
        const aside = [SUGGESTING, TITLING].find(
          (a) => command.message === `/${a.command}`
        )
        if (command.type === "prompt" && aside) {
          const replies = aside === TITLING ? titles : guesses
          // As the extension says it: a status, then the command is done.
          return [
            {
              type: "extension_ui_request",
              id: randomUUID(),
              method: "setStatus",
              statusKey: aside.status,
              statusText: replies.shift() ?? undefined,
            },
            response({ disposition: "handled" }),
          ]
        }
        if (command.type === "prompt") prompts.push(command.message as string)
        if (command.type === "get_available_models") {
          return [response({ models: snapshot ? [{ provider }] : [] })]
        }
        return reply(command)
      })
      current = { finishTurn: (text) => rpc.emit(reply.finishTurn(text)) }
      return rpc
    },
  }
  const compose = () =>
    createPiRuntime({ runner, stateDir: root, environment: { HOME: root } })
  let runtime = compose()
  return {
    get runtime() {
      return runtime
    },
    directory: root,
    willReply: (reply) => void queue.push({ reply }),
    willThink: (think, reply) => void queue.push({ reply, think }),
    willKeepWorking: () => void queue.push({ keepWorking: true }),
    willAsk: (title, options) => void queue.push({ ask: { title, options } }),
    finishTurn: (text) => current!.finishTurn(text),
    willGuess: (text) => void guesses.push(text),
    willTitle: (title) => void titles.push(title),
    provider,
    apiKey,
    async restarted() {
      await runtime.close()
      runtime = compose()
      return runtime
    },
    offered: (id) => offered.get(id) ?? [],
    startedReaching: (id) => reaching.get(id) ?? [],
    read: () =>
      prompts.map((message) => {
        const skill = /^\/skill:(\S+)(?: ([\s\S]*))?$/.exec(message)
        return skill
          ? { skill: skill[1]!, text: skill[2] ?? "" }
          : { text: message }
      }),
    async dispose() {
      await runtime.close()
      rmSync(root, { recursive: true, force: true })
    },
  }
})

function child<Command>(
  answer: (command: Command) => object[]
): RunningProcess & { emit(records: object[]): void } {
  const listeners = new Set<(chunk: Uint8Array) => void>()
  const emit = (records: object[]) => {
    const bytes = Buffer.from(records.map(frame).join(""))
    queueMicrotask(() => {
      for (const listener of listeners) listener(bytes)
    })
  }
  const { promise: exited, resolve } = Promise.withResolvers<ProcessExit>()
  return {
    pid: undefined,
    onStdout(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    onStderr: () => () => {},
    // A fast child can deliver a response and an entire Run in one chunk.
    write: (chunk) => emit(answer(JSON.parse(chunk) as Command)),
    emit,
    exited,
    stop() {
      resolve({ code: 0, signal: null })
      return exited
    },
  }
}
