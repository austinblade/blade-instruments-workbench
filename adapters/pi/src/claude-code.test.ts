import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type {
  RuntimeModel,
  RuntimeModelProvider,
  SignInStep,
} from "@workbench/agent-runtime"
import type { ProcessExit, ProcessStart } from "@workbench/sandbox"
import { afterEach, expect, test, vi } from "vitest"

import {
  CLAUDE_CODE,
  claudeCodeModels,
  createClaudeCode,
  findClaude,
  prepareClaudeCode,
  withClaudeCode,
} from "./claude-code.ts"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

function temp() {
  const dir = mkdtempSync(join(tmpdir(), "workbench-claude-"))
  dirs.push(dir)
  return dir
}

/** A folder on PATH holding an executable `claude`. */
function installed() {
  const bin = join(temp(), "bin")
  mkdirSync(bin)
  const claude = join(bin, "claude")
  writeFileSync(claude, "#!/bin/sh\n")
  chmodSync(claude, 0o755)
  return { bin, claude }
}

/** A Process Runner whose children are scripted one after another. */
function runner() {
  const children: {
    start: ProcessStart
    writes: string[]
    say(text: string): void
    exit(code: number): void
    stop: ReturnType<typeof vi.fn>
  }[] = []
  const start = vi.fn((start: ProcessStart) => {
    const exited = Promise.withResolvers<ProcessExit>()
    const listeners = new Set<(chunk: Uint8Array) => void>()
    const writes: string[] = []
    const stop = vi.fn(async () => {
      const exit = { code: null, signal: "SIGTERM" }
      exited.resolve(exit)
      return exit
    })
    children.push({
      start,
      writes,
      say: (text) => {
        for (const listen of listeners) listen(Buffer.from(text))
      },
      exit: (code) => exited.resolve({ code, signal: null }),
      stop,
    })
    return {
      pid: 1,
      write: (chunk: string) => void writes.push(chunk),
      onStdout: (listener: (chunk: Uint8Array) => void) => {
        listeners.add(listener)
        return () => void listeners.delete(listener)
      },
      onStderr: () => () => {},
      exited: exited.promise,
      stop,
    }
  })
  return { start, children }
}

function setup(path?: string) {
  const agentDir = join(temp(), "agent")
  const run = runner()
  const claudeCode = createClaudeCode({
    runner: run,
    agentDir,
    environment: {
      PATH: path ?? "",
      HOME: "/home/me",
      USER: "me",
      ANTHROPIC_API_KEY: "host-only",
      CLAUDE_CONFIG_DIR: "/home/me/.claude",
    },
  })
  return { agentDir, claudeCode, ...run }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test("finds claude on PATH, and only an executable one", () => {
  const { bin, claude } = installed()
  const plain = join(temp(), "plain")
  mkdirSync(plain)
  writeFileSync(join(plain, "claude"), "not executable")
  expect(findClaude({ PATH: [plain, bin].join(":") })).toBe(claude)
  expect(findClaude({ PATH: plain })).toBeNull()
  expect(findClaude({})).toBeNull()
})

test("without claude installed, Claude Code is listed as missing, and nothing starts", async () => {
  const { claudeCode, start } = setup()
  expect(await claudeCode.provider()).toEqual({
    id: CLAUDE_CODE.id,
    name: "Claude Code",
    methods: ["browser"],
    popular: true,
    signedIn: null,
    missingApp: "Claude Code",
  })
  expect(start).not.toHaveBeenCalled()
})

test("Claude Code is signed in when its own login says so", async () => {
  const { bin, claude } = installed()
  const { claudeCode, children, agentDir } = setup(bin)
  const listed = claudeCode.provider()
  await tick()
  const [status] = children
  expect(status!.start).toMatchObject({
    purpose: "sign-in",
    command: claude,
    args: ["auth", "status", "--json"],
  })
  expect(status!.start.env).toMatchObject({
    CLAUDE_CONFIG_DIR: join(agentDir, "claude-code"),
    HOME: "/home/me",
  })
  expect(status!.start.env).not.toHaveProperty("ANTHROPIC_API_KEY")
  status!.say('{"loggedIn": true, "authMethod": "claude.ai"}')
  status!.exit(0)
  expect(await listed).toMatchObject({ signedIn: "browser" })
  expect(await listed).not.toHaveProperty("missingApp")
})

test("signed out, or unreadable, Claude Code has no Account", async () => {
  const { bin } = installed()
  const { claudeCode, children } = setup(bin)
  const out = claudeCode.provider()
  await tick()
  children[0]!.say('{"loggedIn": false}')
  children[0]!.exit(1)
  expect((await out).signedIn).toBeNull()
  const garbled = claudeCode.provider()
  await tick()
  children[1]!.say("not json")
  children[1]!.exit(0)
  expect((await garbled).signedIn).toBeNull()
})

test("signing in opens Claude Code's page and passes the pasted code back", async () => {
  const { bin } = installed()
  const { claudeCode, children } = setup(bin)
  const steps: SignInStep[] = []
  const attempt = claudeCode.signIn({ method: "browser" }, (step) =>
    steps.push(step)
  )
  await tick()
  const [login] = children
  expect(login!.start.args).toEqual(["auth", "login", "--claudeai"])
  expect(login!.start.env).toMatchObject({ BROWSER: "true" })
  const url = "https://claude.ai/oauth/authorize?abc"
  login!.say(
    `Opening browser to sign in…\nIf the browser didn't open, visit:\n\x1b]8;;${url}\x07${url}\x1b]8;;\x07\nPaste code here if prompted > `
  )
  await expect
    .poll(() => steps)
    .toEqual([{ kind: "open_page", url, pasteCode: true }])
  attempt.answer("abc#123")
  expect(login!.writes).toEqual(["abc#123\n"])
  login!.exit(0)
  expect(await attempt.finished).toBe("signed_in")
})

test("a rejected code fails the Sign-in, and cancelling stops it", async () => {
  const { bin } = installed()
  const { claudeCode, children } = setup(bin)
  const failing = claudeCode.signIn({ method: "browser" }, () => {})
  await tick()
  children[0]!.exit(1)
  await expect(failing.finished).rejects.toThrow("Could not sign in.")
  const cancelled = claudeCode.signIn({ method: "browser" }, () => {})
  await tick()
  cancelled.cancel()
  expect(await cancelled.finished).toBe("cancelled")
  expect(children[1]!.stop).toHaveBeenCalled()
})

test("signing out runs Claude Code's logout", async () => {
  const { bin } = installed()
  const { claudeCode, children } = setup(bin)
  const out = claudeCode.signOut()
  await tick()
  expect(children[0]!.start.args).toEqual(["auth", "logout"])
  children[0]!.exit(0)
  await out
})

test("Claude Code's models are Anthropic's, under Claude Code, without dated ids", () => {
  expect(
    claudeCodeModels([
      { provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5" },
      { provider: "anthropic", id: "claude-opus-4-5-20251101" },
    ]).map(({ provider, id }) => `${provider}/${id}`)
  ).toEqual([`${CLAUDE_CODE.id}/claude-opus-5-5`])
})

test("preparing names the installed claude to the bridge, in pi's agent dir", () => {
  const { bin, claude } = installed()
  const agentDir = join(temp(), "agent")
  mkdirSync(agentDir)
  expect(prepareClaudeCode(agentDir, { PATH: bin })).toBe(claude)
  expect(
    JSON.parse(readFileSync(join(agentDir, "claude-bridge.json"), "utf8"))
  ).toEqual({
    provider: { pathToClaudeCodeExecutable: claude, strictMcpConfig: true },
  })
  expect(prepareClaudeCode(agentDir, { PATH: "" })).toBeNull()
})

test("Claude Code's models are offered, and usable, only while it is signed in", async () => {
  const opus: RuntimeModel = {
    providerId: CLAUDE_CODE.id,
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    thinking: ["off"],
    images: true,
  }
  const anthropic = { ...opus, providerId: "anthropic" }
  let signedIn: RuntimeModelProvider["signedIn"] = null
  const claude = {
    provider: async (): Promise<RuntimeModelProvider> => ({
      id: CLAUDE_CODE.id,
      name: "Claude Code",
      methods: ["browser"],
      popular: true,
      signedIn,
    }),
    signIn: vi.fn(),
    signOut: vi.fn(async () => {}),
  }
  const pi = {
    providers: async () => [],
    models: async () => [anthropic, opus],
    signIn: vi.fn(),
    signOut: vi.fn(async () => {}),
    usableBy: async () => ["anthropic", CLAUDE_CODE.id],
    close: async () => {},
  }
  const refresh = vi.fn()
  const accounts = withClaudeCode(pi, claude, refresh)
  expect(await accounts.models()).toEqual([anthropic])
  expect(await accounts.usableBy("s1")).toEqual(["anthropic"])
  signedIn = "browser"
  expect(await accounts.models()).toEqual([anthropic, opus])
  expect(await accounts.usableBy("s1")).toEqual(["anthropic", CLAUDE_CODE.id])
  expect((await accounts.providers()).map((p) => p.id)).toEqual([
    CLAUDE_CODE.id,
  ])
  await accounts.signOut(CLAUDE_CODE.id)
  expect(claude.signOut).toHaveBeenCalled()
  expect(pi.signOut).not.toHaveBeenCalled()
  expect(refresh).toHaveBeenCalled()
})
