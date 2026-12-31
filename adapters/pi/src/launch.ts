import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

import type { RuntimeAgent, RuntimeSkill } from "@workbench/agent-runtime"
import type { RuntimePaths, StartCredential } from "@workbench/sandbox"

import { builtInsOf } from "./tools.ts"

import { claudeCodeDir, prepareClaudeCode } from "./claude-code.ts"
import { claudeCodeCredential } from "./claude-code-token.ts"

/*
 * How a pi child starts (adr/0004): the pinned package's `./rpc-entry`,
 * under the Host's own Node, with a private agent dir in the State Dir, an
 * environment built from an allowlist, and only adapter-supplied resources
 * enabled (pi still looks for some resources on disk, per ADR 0004).
 */

/** The Host's environment variables a pi child keeps; nothing else passes. */
export const PASSED_ENV = [
  // The agent's shell needs the person's tools, git, ssh and gh setup.
  "PATH",
  "HOME",
  "USERPROFILE",
  "USER",
  "LOGNAME",
  "SHELL",
  "SSH_AUTH_SOCK",
  "TMPDIR",
  "TZ",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TERM",
  // A Host running on Electron's binary is Node only with this set, and
  // its children run on the same binary (adr/0002).
  "ELECTRON_RUN_AS_NODE",
] as const

/**
 * pi's flags. Its discovery is off (skills, extensions, prompt templates,
 * themes, MCP, a Project's own .pi/), and so is its startup network. A
 * Session's Skills are each passed with `--skill`, so pi offers only them.
 */
export const PI_FLAGS = [
  "--no-skills",
  "--no-extensions",
  "--no-prompt-templates",
  "--no-themes",
  "--no-mcp",
  "--no-approve",
  "--offline",
] as const

/** The provider the adapter names a local model server by. */
export const LOCAL_PROVIDER = "workbench-local"

/** A model server on this machine that speaks OpenAI's chat completions. */
export type LocalModel = {
  /** Its API's base URL, such as `http://127.0.0.1:8080/v1`. */
  baseUrl: string
  /** The model's id on that server. */
  model: string
  /** Another model's id on that server, one that thinks. */
  thinkingModel?: string
  /** Whether `model` sees images; neither does, unless this says. */
  images?: boolean
}

export type PiPaths = {
  /** pi's private agent dir: its settings, auth, models and packages. */
  agentDir: string
  /** Where pi keeps its Sessions. */
  sessionDir: string
  /**
   * The Credentials the Host keeps for its children, beside the agent dir
   * and never in it: a pi child may change its agent dir (adr/0018).
   */
  credentialsDir: string
}

/** The adapter's folders inside the State Dir folder it is given. */
export function piPaths(stateDir: string): PiPaths {
  const global = join(homedir(), ".pi")
  const rel = relative(global, resolve(stateDir))
  if (!rel || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)))
    throw new Error("The adapter's State Dir must be outside ~/.pi (adr/0004).")
  return {
    agentDir: resolve(stateDir, "agent"),
    sessionDir: resolve(stateDir, "sessions"),
    credentialsDir: resolve(stateDir, "credentials"),
  }
}

/**
 * Make the folders, private to this user, and write the models file and
 * the claude bridge's. The installed `claude`, or null if there is none
 * and pi shouldn't be given the bridge (adr/0012).
 */
export function prepare(
  paths: PiPaths,
  localModel?: LocalModel,
  from: Record<string, string | undefined> = process.env
) {
  mkdirSync(paths.agentDir, { recursive: true, mode: 0o700 })
  mkdirSync(paths.sessionDir, { recursive: true, mode: 0o700 })
  mkdirSync(paths.credentialsDir, { recursive: true, mode: 0o700 })
  const claude = prepareClaudeCode(paths.agentDir, from)
  if (localModel)
    writeFileSync(
      join(paths.agentDir, "models.json"),
      JSON.stringify(modelsFile(localModel), null, 2),
      { mode: 0o600 }
    )
  return claude
}

/** pi's models.json, naming one local OpenAI-compatible model. */
export function modelsFile({
  baseUrl,
  model,
  thinkingModel,
  images = false,
}: LocalModel) {
  const entry = (id: string, reasoning: boolean, sees = false) => ({
    id,
    name: id,
    reasoning,
    input: sees ? ["text", "image"] : ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  })
  return {
    providers: {
      [LOCAL_PROVIDER]: {
        name: "Local model",
        baseUrl,
        api: "openai-completions",
        apiKey: "local",
        models: [
          entry(model, false, images),
          ...(thinkingModel ? [entry(thinkingModel, true)] : []),
        ],
      },
    },
  }
}

/** The child's whole environment: the allowlist, then pi's own. */
export function environment(
  from: Record<string, string | undefined>,
  paths: PiPaths
): Record<string, string> {
  const env: Record<string, string> = {}
  for (const name of PASSED_ENV) {
    const value = from[name]
    if (value !== undefined) env[name] = value
  }
  return {
    ...env,
    PI_CODING_AGENT_DIR: paths.agentDir,
    PI_CODING_AGENT_SESSION_DIR: paths.sessionDir,
    PI_OFFLINE: "1",
    // The workbench's own Claude Code login, never ~/.claude (adr/0012).
    CLAUDE_CONFIG_DIR: claudeCodeDir(paths.agentDir),
    // Under the sandbox `claude` reaches Anthropic at nono's address on
    // this machine (adr/0018): it is still Anthropic's own API, as the
    // bridge says of its own proxy.
    _CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL: "1",
  }
}

/**
 * The Credentials a pi child is given: Claude Code's token, while the Host
 * keeps one and `claude` is installed (adr/0018).
 */
export function credentialsOf(
  paths: PiPaths,
  claude: string | null
): StartCredential[] {
  const token = claude ? claudeCodeCredential(paths.credentialsDir) : undefined
  return token ? [token] : []
}

/** What a pi child starts with, beyond the flags every child has. */
export type ChildArgs = {
  /** A model server on this machine for the Agent to use. */
  localModel?: LocalModel
  /** The Session pi resumes in its working folder (adr/0010). */
  sessionId?: string
  /** More pi extensions it loads, after the adapter's own. */
  extensions?: readonly string[]
  /** The Skills it offers, each by its SKILL.md. */
  skills?: readonly RuntimeSkill[]
  /** The Named Agent it is, if any. */
  agent?: RuntimeAgent
  /** The names of the Agent Tools the Host registers in it. */
  agentTools?: readonly string[]
}

/**
 * The arguments after Node's own: the entry, then pi's flags; with
 * `sessionId`, the Session pi resumes in its working folder (adr/0010);
 * a `--skill` for each of `skills`' SKILL.md; the adapter's own pi
 * extensions (model-refresh.ts, suggested-prompt.ts, session-title.ts), and
 * `extensions` after them; and a Named Agent's (`agentFlags`).
 */
export function piArgs(
  entry: string,
  {
    localModel,
    sessionId,
    extensions = [],
    skills = [],
    agent,
    agentTools = [],
  }: ChildArgs = {}
) {
  return [
    entry,
    ...PI_FLAGS,
    ...(sessionId ? ["--session-id", sessionId] : []),
    ...skills.flatMap((skill) => ["--skill", skill.path]),
    "-e",
    fileURLToPath(new URL("./model-refresh.ts", import.meta.url)),
    "-e",
    fileURLToPath(new URL("./suggested-prompt.ts", import.meta.url)),
    "-e",
    fileURLToPath(new URL("./session-title.ts", import.meta.url)),
    "-e",
    fileURLToPath(new URL("./keep-extension.ts", import.meta.url)),
    ...extensions.flatMap((path) => ["-e", path]),
    ...(localModel ? ["--model", `${LOCAL_PROVIDER}/${localModel.model}`] : []),
    ...(agent ? agentFlags(agent, agentTools) : []),
  ]
}

/**
 * A Named Agent's flags: its instructions appended to pi's system prompt,
 * and, if it limits its Tool Kinds, pi's tools allowlisted to the built-ins
 * of those kinds. pi's allowlist filters extension tools too, so the Host's
 * own Agent Tools are named in it as well.
 */
function agentFlags(agent: RuntimeAgent, agentTools: readonly string[]) {
  const prompt = ["--append-system-prompt", agent.instructions]
  if (!agent.tools) return prompt
  const allowed = [...builtInsOf(agent.tools), ...agentTools]
  return [
    ...prompt,
    ...(allowed.length
      ? ["--tools", allowed.join(",")]
      : ["--no-builtin-tools"]),
  ]
}

/** The pinned pi's RPC entry, resolved through its package's exports. */
export function rpcEntry() {
  return fileURLToPath(
    import.meta.resolve("@earendil-works/pi-coding-agent/rpc-entry")
  )
}

/**
 * What a pi child needs to run at all, whatever its Sandbox Policy: its
 * Runtime Paths (adr/0017). It reads the Node that runs it, the
 * workbench's own code (the pinned pi, its extensions and theirs, all
 * under the folder its packages are installed in), its Skills and the
 * person's `claude`; it changes its agent dir and its Sessions.
 */
export function runtimePaths({
  node,
  entry,
  skills,
  paths,
  claude,
}: {
  node: string
  entry: string
  skills: readonly RuntimeSkill[]
  paths: PiPaths
  claude: string | null
}): RuntimePaths {
  const real = (path: string) => (existsSync(path) ? realpathSync(path) : path)
  const read = [
    installationOf(real(node)),
    packagesOf(real(entry)),
    ...skills.map((skill) => dirname(skill.path)),
    ...(claude ? [real(claude)] : []),
  ]
  return {
    read: [...new Set(read)],
    write: [paths.agentDir, paths.sessionDir],
  }
}

/** The folder a Node binary was installed into: the one above its `bin`. */
function installationOf(node: string) {
  const bin = dirname(node)
  // Electron's binary sits in its app's Contents/MacOS (adr/0002).
  return dirname(bin)
}

/** The folder holding the outermost `node_modules` `file` is in. */
function packagesOf(file: string) {
  const at = file.indexOf(`${sep}node_modules${sep}`)
  return at === -1 ? dirname(file) : file.slice(0, at)
}
