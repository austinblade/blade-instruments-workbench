import { accessSync, constants, mkdirSync, writeFileSync } from "node:fs"
import { delimiter, isAbsolute, join } from "node:path"
import { fileURLToPath } from "node:url"

import type {
  AgentRuntime,
  RuntimeModelProvider,
  SignInAttempt,
  SignInRequest,
  SignInStep,
} from "@workbench/agent-runtime"
import type { ProcessRunner, RunningProcess } from "@workbench/sandbox"

import type { PiModel } from "./catalog.ts"

/*
 * Claude Code as a Model Provider (adr/0012). The pinned claude bridge
 * offers Claude Code's models to pi; the person's installed `claude`, with
 * a login of the Host's own under pi's agent dir, signs in, out, and runs
 * them. Every `claude` this module starts goes through the Process Runner.
 */

/** Claude Code, by the provider id the bridge registers its models under. */
export const CLAUDE_CODE = { id: "claude-bridge", name: "Claude Code" }

/** The workbench's own Claude Code login and session files, in pi's agent dir. */
export const claudeCodeDir = (agentDir: string) => join(agentDir, "claude-code")

/** The bridge's pi extension, from the pinned package. */
export const bridgeExtension = () =>
  fileURLToPath(import.meta.resolve("pi-claude-bridge/src/index.ts"))

/** The Host's variables a `claude` child keeps; nothing else passes. */
const PASSED_ENV = [
  "PATH",
  "HOME",
  "USERPROFILE",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TZ",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
] as const

type Environment = Readonly<Record<string, string | undefined>>

/** The person's installed `claude`, the first executable one on PATH. */
export function findClaude(environment: Environment): string | null {
  for (const dir of (environment.PATH ?? "").split(delimiter)) {
    if (!dir || !isAbsolute(dir)) continue
    const path = join(dir, "claude")
    try {
      accessSync(path, constants.X_OK)
      return path
    } catch {
      continue
    }
  }
  return null
}

/**
 * Make Claude Code's folder, and name the installed `claude` to the bridge
 * in `claude-bridge.json`. The `claude` found, or null when it isn't
 * installed and pi shouldn't be given the bridge.
 */
export function prepareClaudeCode(agentDir: string, environment: Environment) {
  const claude = findClaude(environment)
  if (!claude) return null
  mkdirSync(claudeCodeDir(agentDir), { recursive: true, mode: 0o700 })
  writeFileSync(
    join(agentDir, "claude-bridge.json"),
    JSON.stringify(
      {
        provider: { pathToClaudeCodeExecutable: claude, strictMcpConfig: true },
      },
      null,
      2
    ),
    { mode: 0o600 }
  )
  return claude
}

/**
 * Claude Code's models: Anthropic's catalogue, as the bridge builds its own,
 * without the dated snapshot ids it never offers.
 */
export function claudeCodeModels(anthropic: readonly PiModel[]): PiModel[] {
  return anthropic
    .filter(({ id }) => !/-20\d{6}$/.test(id))
    .map((model) => ({ ...model, provider: CLAUDE_CODE.id }))
}

export type ClaudeCodeOptions = {
  runner: ProcessRunner
  /** pi's private agent dir, inside the State Dir. */
  agentDir: string
  /** Whose variables `claude` children pick from: the Host's by default. */
  environment?: Environment
}

export type ClaudeCode = ReturnType<typeof createClaudeCode>

const STATUS_TIMEOUT_MS = 15_000
const SIGN_IN_TIMEOUT_MS = 20 * 60_000

export function createClaudeCode(options: ClaudeCodeOptions) {
  const { runner, agentDir, environment = process.env } = options

  function start(args: string[], extra: Record<string, string> = {}) {
    const claude = findClaude(environment)
    if (!claude) return null
    const dir = claudeCodeDir(agentDir)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const env: Record<string, string> = {}
    for (const name of PASSED_ENV) {
      const value = environment[name]
      if (value !== undefined) env[name] = value
    }
    return runner.start({
      project: agentDir,
      purpose: "sign-in",
      cwd: agentDir,
      command: claude,
      args,
      env: { ...env, CLAUDE_CONFIG_DIR: dir, ...extra },
    })
  }

  /** Run `claude` to its end: its exit code and what it wrote. */
  async function run(args: string[], timeoutMs: number) {
    const child = start(args)
    if (!child) return null
    const chunks: Uint8Array[] = []
    const off = child.onStdout((chunk) => chunks.push(chunk))
    const deadline = setTimeout(() => void child.stop(), timeoutMs)
    try {
      const { code } = await child.exited
      return { code, out: Buffer.concat(chunks).toString("utf8") }
    } finally {
      clearTimeout(deadline)
      off()
    }
  }

  return {
    /** Claude Code, as Accounts lists it. */
    async provider(): Promise<RuntimeModelProvider> {
      const listed = {
        ...CLAUDE_CODE,
        methods: ["browser"] as const,
        popular: true,
      }
      if (!findClaude(environment))
        return { ...listed, signedIn: null, missingApp: CLAUDE_CODE.name }
      const status = await run(
        ["auth", "status", "--json"],
        STATUS_TIMEOUT_MS
      ).catch(() => null)
      return { ...listed, signedIn: loggedIn(status?.out) ? "browser" : null }
    },

    /** `claude auth login`: open the page it prints, pass back the code. */
    signIn(
      request: SignInRequest,
      step: (step: SignInStep) => void
    ): SignInAttempt {
      if (request.method !== "browser")
        return failed("Claude Code signs in through the browser.")
      let child: RunningProcess | null
      try {
        // Claude Code would open the page itself; the Workbench does.
        child = start(["auth", "login", "--claudeai"], { BROWSER: "true" })
      } catch {
        child = null
      }
      if (!child) return failed("Could not sign in.")
      return follow(child, step)
    },

    async signOut() {
      const result = await run(["auth", "logout"], STATUS_TIMEOUT_MS)
      if (result?.code !== 0) throw new Error("Could not sign out.")
    },
  }
}

function loggedIn(out: string | undefined) {
  try {
    return (JSON.parse(out ?? "") as { loggedIn?: unknown }).loggedIn === true
  } catch {
    return false
  }
}

function failed(message: string): SignInAttempt {
  const finished = Promise.reject(new Error(message))
  finished.catch(() => {})
  return { answer() {}, cancel() {}, finished }
}

// What `claude auth login` prints: the page, in an OSC 8 link, then a
// prompt. The page is the first https URL, up to a space or control code.
function pageIn(text: string) {
  const start = text.indexOf("https://")
  if (start === -1) return null
  let end = start
  while (end < text.length && text.charCodeAt(end) > 0x20) end++
  return end === text.length ? null : text.slice(start, end)
}

function follow(
  child: RunningProcess,
  step: (step: SignInStep) => void
): SignInAttempt {
  let said = ""
  let shown = false
  let cancelled = false
  const off = child.onStdout((chunk) => {
    if (shown) return
    said += Buffer.from(chunk).toString("utf8")
    const url = pageIn(said)
    if (!url) return
    shown = true
    step({ kind: "open_page", url, pasteCode: true })
  })
  const deadline = setTimeout(() => void child.stop(), SIGN_IN_TIMEOUT_MS)
  const finished = child.exited
    .then(({ code }) => {
      if (cancelled) return "cancelled" as const
      if (code === 0) return "signed_in" as const
      throw new Error("Could not sign in.")
    })
    .finally(() => {
      clearTimeout(deadline)
      off()
    })
  return {
    answer(code) {
      if (cancelled) return
      try {
        child.write(`${code.trim()}\n`)
        step({ kind: "progress", text: "Completing sign-in…" })
      } catch {
        void child.stop()
      }
    },
    cancel() {
      if (cancelled) return
      cancelled = true
      void child.stop()
    },
    finished,
  }
}

type PiAccounts = Pick<
  AgentRuntime,
  "providers" | "signIn" | "signOut" | "models" | "usableBy"
> & { close(): Promise<void> }

/**
 * pi's Accounts, with Claude Code among them: listed with the rest, signed
 * in and out itself, and its models offered and usable only while it is
 * signed in.
 */
export function withClaudeCode(
  pi: PiAccounts,
  claude: Pick<ClaudeCode, "provider" | "signIn" | "signOut">,
  refreshSessions: () => void | Promise<void>
): PiAccounts {
  const signedIn = async () =>
    (await claude.provider().catch(() => null))?.signedIn != null
  const unlessSignedOut = async <T>(all: T[], provider: (item: T) => string) =>
    (await signedIn())
      ? all
      : all.filter((item) => provider(item) !== CLAUDE_CODE.id)
  return {
    ...pi,
    async providers() {
      const [own, rest] = await Promise.all([claude.provider(), pi.providers()])
      return [own, ...rest.filter(({ id }) => id !== CLAUDE_CODE.id)]
    },
    async models() {
      return unlessSignedOut(await pi.models(), (m) => m.providerId)
    },
    async usableBy(sessionId) {
      return unlessSignedOut(await pi.usableBy(sessionId), (id) => id)
    },
    signIn(provider, request, step) {
      if (provider !== CLAUDE_CODE.id) return pi.signIn(provider, request, step)
      const attempt = claude.signIn(request, step)
      return {
        ...attempt,
        finished: attempt.finished.then(async (outcome) => {
          if (outcome === "signed_in") await refreshSessions()
          return outcome
        }),
      }
    },
    async signOut(provider) {
      if (provider !== CLAUDE_CODE.id) return pi.signOut(provider)
      await claude.signOut()
      await refreshSessions()
    },
  }
}
