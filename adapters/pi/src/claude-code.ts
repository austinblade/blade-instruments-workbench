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
import type { ProcessRunner, RunningPty } from "@workbench/sandbox"

import type { PiModel } from "./catalog.ts"
import {
  followSetupToken,
  forgetToken,
  isToken,
  keepToken,
  keptBy,
} from "./claude-code-token.ts"

/*
 * Claude Code as a Model Provider (adr/0012). The pinned claude bridge
 * offers Claude Code's models to pi; the person's installed `claude` runs
 * them, with a token from `claude setup-token` that the Host keeps beside
 * pi's agent dir, and that the sandboxed Agent holds only a stand-in for
 * (adr/0018). Every `claude` this module starts goes through the Process
 * Runner.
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
  /** Where the Host keeps its children's Credentials (PiPaths). */
  credentialsDir: string
  /** Whose variables `claude` children pick from: the Host's by default. */
  environment?: Environment
}

export type ClaudeCode = ReturnType<typeof createClaudeCode>

/** Wide enough that `claude` never wraps its page or its token. */
const PTY_COLS = 1000

export function createClaudeCode(options: ClaudeCodeOptions) {
  const {
    runner,
    agentDir,
    credentialsDir,
    environment = process.env,
  } = options

  /** `claude setup-token`, on a terminal of the Process Runner's. */
  function setupToken() {
    const claude = findClaude(environment)
    if (!claude || !runner.startPty) return null
    const dir = claudeCodeDir(agentDir)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const env: Record<string, string> = {}
    for (const name of PASSED_ENV) {
      const value = environment[name]
      if (value !== undefined) env[name] = value
    }
    return runner.startPty({
      project: agentDir,
      purpose: "sign-in",
      cwd: agentDir,
      command: claude,
      args: ["setup-token"],
      env: {
        ...env,
        TERM: "xterm-256color",
        CLAUDE_CONFIG_DIR: dir,
        // Claude Code would open the page itself; the Workbench does.
        BROWSER: "true",
      },
      cols: PTY_COLS,
      rows: 40,
    })
  }

  return {
    /** Claude Code, as Accounts lists it. */
    async provider(): Promise<RuntimeModelProvider> {
      const listed = {
        ...CLAUDE_CODE,
        methods: ["browser", "api_key"] as const,
        keyName: "token",
        popular: true,
      }
      if (!findClaude(environment))
        return { ...listed, signedIn: null, missingApp: CLAUDE_CODE.name }
      return { ...listed, signedIn: keptBy(credentialsDir) }
    },

    /**
     * Through the browser, `claude setup-token`: open the page it prints,
     * pass back the code, and keep the token it prints. Or keep a token
     * the person made with it themselves.
     */
    signIn(
      request: SignInRequest,
      step: (step: SignInStep) => void
    ): SignInAttempt {
      if (request.method === "api_key") {
        const token = request.key.trim()
        if (!isToken(token))
          return failed(
            "Paste the token `claude setup-token` prints: it starts sk-ant-oat01-."
          )
        try {
          keepToken(credentialsDir, token, "api_key")
        } catch {
          return failed("Could not keep the token.")
        }
        return settled("signed_in")
      }
      if (request.method !== "browser")
        return failed("Claude Code signs in through the browser.")
      let child: RunningPty | null
      try {
        child = setupToken()
      } catch {
        child = null
      }
      if (!child) return failed("Could not sign in.")
      return followSetupToken(child, step, (token) =>
        keepToken(credentialsDir, token, "browser")
      )
    },

    async signOut() {
      forgetToken(credentialsDir)
    },
  }
}

function failed(message: string): SignInAttempt {
  const finished = Promise.reject(new Error(message))
  finished.catch(() => {})
  return { answer() {}, cancel() {}, finished }
}

function settled(outcome: "signed_in"): SignInAttempt {
  return { answer() {}, cancel() {}, finished: Promise.resolve(outcome) }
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
