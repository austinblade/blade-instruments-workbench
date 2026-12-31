import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type {
  RuntimeModel,
  RuntimeModelProvider,
  SignInStep,
} from "@workbench/agent-runtime"
import type { ProcessExit, ProcessStart, PtyStart } from "@workbench/sandbox"
import { afterEach, expect, test, vi } from "vitest"

import { claudeCodeCredential, claudeCodeToken } from "./claude-code-token.ts"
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
  /** On a terminal: what it says arrives as text, and it can be resized. */
  const startPty = vi.fn((pty: PtyStart) => {
    const child = start(pty)
    return {
      pid: 1,
      write: child.write,
      resize: () => {},
      onData: (listener: (data: string) => void) =>
        child.onStdout((chunk) => listener(Buffer.from(chunk).toString())),
      exited: child.exited,
      stop: child.stop,
    }
  })
  return { start, startPty, children }
}

function setup(path?: string) {
  const agentDir = join(temp(), "agent")
  const credentialsDir = join(temp(), "credentials")
  const run = runner()
  const claudeCode = createClaudeCode({
    runner: run,
    agentDir,
    credentialsDir,
    environment: {
      PATH: path ?? "",
      HOME: "/home/me",
      USER: "me",
      ANTHROPIC_API_KEY: "host-only",
      CLAUDE_CONFIG_DIR: "/home/me/.claude",
    },
  })
  return { agentDir, credentialsDir, claudeCode, ...run }
}

/** The token the Host keeps for Claude Code, if it keeps one. */
const kept = (credentialsDir: string) => {
  try {
    return readFileSync(claudeCodeToken(credentialsDir), "utf8")
  } catch {
    return undefined
  }
}

const TOKEN = `sk-ant-oat01-${"a1B2_c3-".repeat(12)}`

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
    methods: ["browser", "api_key"],
    keyName: "token",
    popular: true,
    signedIn: null,
    missingApp: "Claude Code",
  })
  expect(start).not.toHaveBeenCalled()
})

test("Claude Code is signed in while the Host keeps its token, and asks no `claude`", async () => {
  const { bin } = installed()
  const { claudeCode, start, credentialsDir } = setup(bin)
  expect((await claudeCode.provider()).signedIn).toBeNull()
  await claudeCode.signIn({ method: "api_key", key: TOKEN }, () => {}).finished
  expect(await claudeCode.provider()).toMatchObject({ signedIn: "api_key" })
  expect(kept(credentialsDir)).toBe(TOKEN)
  expect(start).not.toHaveBeenCalled()
})

test("the token is kept private to this user, outside pi's agent dir", async () => {
  const { bin } = installed()
  const { claudeCode, credentialsDir, agentDir } = setup(bin)
  await claudeCode.signIn({ method: "api_key", key: `  ${TOKEN}\n` }, () => {})
    .finished
  const file = claudeCodeToken(credentialsDir)
  expect(statSync(file).mode & 0o777).toBe(0o600)
  expect(statSync(credentialsDir).mode & 0o777).toBe(0o700)
  expect(file.startsWith(agentDir)).toBe(false)
  expect(kept(credentialsDir)).toBe(TOKEN)
})

test("a pasted key that isn't a Claude Code token is refused, and nothing is kept", async () => {
  const { bin } = installed()
  const { claudeCode, credentialsDir } = setup(bin)
  await expect(
    claudeCode.signIn({ method: "api_key", key: "sk-ant-api03-key" }, () => {})
      .finished
  ).rejects.toThrow(/claude setup-token/)
  expect(kept(credentialsDir)).toBeUndefined()
})

test("signing in runs `claude setup-token` on a terminal, opens its page and keeps the token it prints", async () => {
  const { bin, claude } = installed()
  const { claudeCode, children, startPty, agentDir, credentialsDir } =
    setup(bin)
  const steps: SignInStep[] = []
  const attempt = claudeCode.signIn({ method: "browser" }, (step) =>
    steps.push(step)
  )
  await tick()
  const [setupToken] = children
  expect(startPty).toHaveBeenCalledOnce()
  expect(setupToken!.start).toMatchObject({
    purpose: "sign-in",
    command: claude,
    args: ["setup-token"],
  })
  expect(setupToken!.start.env).toMatchObject({
    BROWSER: "true",
    CLAUDE_CONFIG_DIR: join(agentDir, "claude-code"),
    HOME: "/home/me",
  })
  expect(setupToken!.start.env).not.toHaveProperty("ANTHROPIC_API_KEY")
  const url = "https://claude.ai/oauth/authorize?abc"
  setupToken!.say(
    `\x1b[1mBrowser didn't open?\x1b[22m Use the URL below\r\n\x1b]8;id=x;${url}\x1b\\${url}\x1b]8;;\x1b\\\r\n Paste code here if prompted\r\n > `
  )
  await expect
    .poll(() => steps)
    .toEqual([{ kind: "open_page", url, pasteCode: true }])
  attempt.answer("abc#123")
  expect(setupToken!.writes).toEqual(["abc#123\r"])
  setupToken!.say(
    `\x1b[32m✓\x1b[39m Long-lived authentication token created successfully!\r\n\r\nYour OAuth token (valid for 1 year):\r\n\r\n\x1b[33m${TOKEN}\x1b[39m\r\n\r\nStore this token securely.\r\n`
  )
  setupToken!.exit(0)
  expect(await attempt.finished).toBe("signed_in")
  expect(kept(credentialsDir)).toBe(TOKEN)
  expect(await claudeCode.provider()).toMatchObject({ signedIn: "browser" })
})

test("a rejected code fails the Sign-in, and cancelling stops it", async () => {
  const { bin } = installed()
  const { claudeCode, children, credentialsDir } = setup(bin)
  const failing = claudeCode.signIn({ method: "browser" }, () => {})
  await tick()
  children[0]!.exit(1)
  await expect(failing.finished).rejects.toThrow("Could not sign in.")
  const cancelled = claudeCode.signIn({ method: "browser" }, () => {})
  await tick()
  cancelled.cancel()
  expect(await cancelled.finished).toBe("cancelled")
  expect(children[1]!.stop).toHaveBeenCalled()
  expect(kept(credentialsDir)).toBeUndefined()
})

test("a `setup-token` that ends without printing a token fails, and nothing is kept", async () => {
  const { bin } = installed()
  const { claudeCode, children, credentialsDir } = setup(bin)
  const attempt = claudeCode.signIn({ method: "browser" }, () => {})
  await tick()
  children[0]!.say("Something went wrong.\r\n")
  children[0]!.exit(0)
  await expect(attempt.finished).rejects.toThrow("Could not sign in.")
  expect(kept(credentialsDir)).toBeUndefined()
})

test("signing out forgets the token", async () => {
  const { bin } = installed()
  const { claudeCode, credentialsDir, start } = setup(bin)
  await claudeCode.signIn({ method: "api_key", key: TOKEN }, () => {}).finished
  await claudeCode.signOut()
  expect(kept(credentialsDir)).toBeUndefined()
  expect((await claudeCode.provider()).signedIn).toBeNull()
  expect(start).not.toHaveBeenCalled()
})

test("a start is given the kept token as a Credential for Anthropic's API, while there is one", async () => {
  const { bin } = installed()
  const { claudeCode, credentialsDir } = setup(bin)
  expect(claudeCodeCredential(credentialsDir)).toBeUndefined()
  await claudeCode.signIn({ method: "api_key", key: TOKEN }, () => {}).finished
  expect(claudeCodeCredential(credentialsDir)).toEqual({
    origin: "https://api.anthropic.com",
    env: "CLAUDE_CODE_OAUTH_TOKEN",
    baseUrlEnv: "ANTHROPIC_BASE_URL",
    file: claudeCodeToken(credentialsDir),
    header: { name: "Authorization", value: "Bearer {}" },
    standIn: "sk-ant-oat01-{}",
  })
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
