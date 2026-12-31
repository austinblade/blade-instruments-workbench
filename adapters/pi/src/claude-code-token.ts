import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import type { SignInAttempt, SignInStep } from "@workbench/agent-runtime"
import type { RunningPty, StartCredential } from "@workbench/sandbox"

/*
 * The token the Host keeps for Claude Code (adr/0018): a year-long
 * subscription token from `claude setup-token`, in pi's credentials
 * folder, private to this user and out of the Agent's reach. A start is
 * given it as a Credential; the sandboxed Agent holds only a stand-in.
 */

const SIGN_IN_TIMEOUT_MS = 20 * 60_000

/** The token the Host keeps for Claude Code, from `claude setup-token`. */
export const claudeCodeToken = (credentialsDir: string) =>
  join(credentialsDir, "claude-code")

/** How the token was signed in to: through the browser, or pasted. */
const signedInBy = (credentialsDir: string) =>
  join(credentialsDir, "claude-code.method")

/** A Claude Code token: a subscription OAuth token, as `setup-token` prints it. */
const TOKEN = /sk-ant-oat01-[A-Za-z0-9_-]{16,}/

/** Whether `text` is a Claude Code token, and nothing else. */
export const isToken = (text: string) => TOKEN.exec(text)?.[0] === text

/**
 * Claude Code's token as a start is given it: sent to Anthropic's API as
 * `claude` sends a token in `CLAUDE_CODE_OAUTH_TOKEN`, to
 * `ANTHROPIC_BASE_URL` when the sandbox gives it one. Undefined while the
 * Host keeps none.
 */
export function claudeCodeCredential(
  credentialsDir: string
): StartCredential | undefined {
  const file = claudeCodeToken(credentialsDir)
  if (!existsSync(file)) return undefined
  return {
    origin: "https://api.anthropic.com",
    env: "CLAUDE_CODE_OAUTH_TOKEN",
    baseUrlEnv: "ANTHROPIC_BASE_URL",
    file,
    header: { name: "Authorization", value: "Bearer {}" },
    standIn: "sk-ant-oat01-{}",
  }
}

/** Keep `token`, private to this user, and how it was signed in to. */
export function keepToken(
  credentialsDir: string,
  token: string,
  method: "browser" | "api_key"
) {
  mkdirSync(credentialsDir, { recursive: true, mode: 0o700 })
  chmodSync(credentialsDir, 0o700)
  const file = claudeCodeToken(credentialsDir)
  const next = `${file}.${process.pid}.tmp`
  writeFileSync(next, token, { mode: 0o600 })
  renameSync(next, file)
  writeFileSync(signedInBy(credentialsDir), method, { mode: 0o600 })
}

export function forgetToken(credentialsDir: string) {
  rmSync(claudeCodeToken(credentialsDir), { force: true })
  rmSync(signedInBy(credentialsDir), { force: true })
}

/** How the Host's token was signed in to, or null if it keeps none. */
export function keptBy(credentialsDir: string): "browser" | "api_key" | null {
  if (!existsSync(claudeCodeToken(credentialsDir))) return null
  try {
    const method = readFileSync(signedInBy(credentialsDir), "utf8").trim()
    return method === "api_key" ? "api_key" : "browser"
  } catch {
    return "browser"
  }
}

// What `claude setup-token` prints: the page, in an OSC 8 link, then a
// prompt. The page is the first https URL, up to a space or control code.
function pageIn(text: string) {
  const start = text.indexOf("https://")
  if (start === -1) return null
  let end = start
  while (end < text.length && text.charCodeAt(end) > 0x20) end++
  return end === text.length ? null : text.slice(start, end)
}

/**
 * Follow `claude setup-token` on its terminal: show the page it prints,
 * pass back the pasted code, and `keep` the token it prints once it ends.
 */
export function followSetupToken(
  child: RunningPty,
  step: (step: SignInStep) => void,
  keep: (token: string) => void
): SignInAttempt {
  let said = ""
  let shown = false
  let answered = false
  let cancelled = false
  const off = child.onData((data) => {
    said += data
    if (shown) return
    const url = pageIn(said)
    if (!url) return
    shown = true
    said = ""
    step({ kind: "open_page", url, pasteCode: true })
  })
  const deadline = setTimeout(() => void child.stop(), SIGN_IN_TIMEOUT_MS)
  const finished = child.exited
    .then(({ code }) => {
      if (cancelled) return "cancelled" as const
      // The token comes after the code, perhaps over many chunks: what
      // came before can't hold it.
      const token = answered ? TOKEN.exec(said)?.[0] : undefined
      if (code !== 0 || !token) throw new Error("Could not sign in.")
      keep(token)
      return "signed_in" as const
    })
    .finally(() => {
      clearTimeout(deadline)
      off()
    })
  return {
    answer(code) {
      if (cancelled) return
      answered = true
      said = ""
      child.write(`${code.trim()}\r`)
      step({ kind: "progress", text: "Completing sign-in…" })
    },
    cancel() {
      if (cancelled) return
      cancelled = true
      void child.stop()
    },
    finished,
  }
}
