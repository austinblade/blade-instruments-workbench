import { randomUUID } from "node:crypto"
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { ModelRuntime } from "@earendil-works/pi-coding-agent"
import type {
  RuntimeModelProvider,
  SignInMethod,
  SignInRequest,
} from "@workbench/agent-runtime"

import { runtimeModel, type PiModel } from "./catalog.ts"
import { claudeCodeModels } from "./claude-code.ts"
import {
  authLines,
  type AuthInput,
  type AuthOutput,
  type AuthRequest,
} from "./auth-wire.ts"

type Provider = {
  id: string
  name: string
  auth: { apiKey?: { login?: unknown }; oauth?: unknown }
}

type Interaction = Parameters<ModelRuntime["login"]>[2]
type Prompt = Parameters<Interaction["prompt"]>[0]
type Notify = Interaction["notify"]
type Output = (message: AuthOutput) => void

export type AuthSdk = Pick<
  ModelRuntime,
  "logout" | "settleCredentialWrites" | "listCredentials"
> & {
  /** The models a signed-in provider offers. */
  getAvailable(): Promise<readonly PiModel[]>
  /** Every model of `provider` in pi's catalogue, signed in or not. */
  getModels(provider: string): readonly PiModel[]
  getProviders(): readonly Provider[]
  login(...input: Parameters<ModelRuntime["login"]>): Promise<unknown>
}

const POPULAR = new Set([
  "anthropic",
  "openai",
  "google",
  "github-copilot",
  "openrouter",
])
const BROWSER = new Set([
  "anthropic",
  "openai",
  "openai-codex",
  "openrouter",
  "radius",
])
const DEVICE = new Set([
  "github-copilot",
  "kimi-coding",
  "meta",
  "openai-codex",
  "radius",
  "xai",
])
const EXTRA_KEY_FIELDS = new Set([
  "cloudflare-ai-gateway",
  "cloudflare-workers-ai",
])

// SDK 1.11.0 advertises OAuth but not its interaction modality. Unknown OAuth
// flows aren't offered until we know they fit the Accounts port.
function methods(provider: Provider): SignInMethod[] {
  const { id, auth } = provider
  const supported: SignInMethod[] = []
  if (auth.oauth && DEVICE.has(id) && !BROWSER.has(id))
    supported.push("device_code")
  if (typeof auth.apiKey?.login === "function" && !EXTRA_KEY_FIELDS.has(id))
    supported.push("api_key")
  if (auth.oauth && BROWSER.has(id)) {
    supported.push("browser")
    if (DEVICE.has(id)) supported.push("device_code")
  }
  return supported
}

function storedMethodFile(dir: string, id: string) {
  // Only called for fixed provider ids that support both OAuth modes.
  return join(dir, `auth-method-${id}`)
}

function signedIn(
  dir: string,
  id: string,
  type: string | undefined
): SignInMethod | null {
  if (type === "api_key") return "api_key"
  if (type !== "oauth") return null
  if (!BROWSER.has(id)) return DEVICE.has(id) ? "device_code" : null
  if (!DEVICE.has(id)) return "browser"
  try {
    return readFileSync(storedMethodFile(dir, id), "utf8") === "device_code"
      ? "device_code"
      : "browser"
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error
    return "browser" // An OAuth account from before the adapter recorded its modality.
  }
}

function rememberMethod(dir: string, id: string, method: SignInMethod) {
  if (method === "api_key" || !BROWSER.has(id) || !DEVICE.has(id)) return
  // Listing may run in a different child while a mutation completes.
  const path = storedMethodFile(dir, id)
  const temporary = `${path}.${randomUUID()}`
  try {
    writeFileSync(temporary, method, { mode: 0o600, flag: "wx" })
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}

async function list(
  sdk: AuthSdk,
  dir: string
): Promise<RuntimeModelProvider[]> {
  const stored = new Map(
    (await sdk.listCredentials()).map(({ providerId, type }) => [
      providerId,
      type,
    ])
  )
  return sdk.getProviders().flatMap((provider) => {
    const { id, name } = provider
    const offered = methods(provider)
    if (!offered.length) return []
    return [
      {
        id,
        name,
        methods: offered,
        popular: POPULAR.has(id),
        signedIn: signedIn(dir, id, stored.get(id)),
      },
    ]
  })
}

function hasCode(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code
}

function deviceId(dir: string): string {
  const path = join(dir, "auth-device-id")
  try {
    writeFileSync(path, randomUUID(), { flag: "wx", mode: 0o600 })
  } catch (error) {
    if (!hasCode(error, "EEXIST")) throw error
  }
  return readFileSync(path, "utf8")
}

function publicUrl(value: string): URL {
  const url = new URL(value)
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error()
  return url
}

function chosenOption(
  provider: string,
  method: SignInMethod,
  prompt: Extract<Prompt, { type: "select" }>
) {
  const keyChoices = new Map([
    ["amazon-bedrock", "bearer-token"],
    ["google-vertex", "api-key"],
  ])
  const choice = method === "api_key" ? keyChoices.get(provider) : method
  const option = prompt.options.find(
    ({ id }) =>
      id === choice || (choice === "device_code" && id === "device-code")
  )
  if (!option) throw new Error()
  return option.id
}

function loginInteraction(
  provider: string,
  request: SignInRequest,
  signal: AbortSignal,
  out: Output
) {
  let key = request.method === "api_key" ? request.key.trim() : undefined
  // pi's key storage supports shell and environment references, but the port
  // supplies a literal Credential, never a command or an env reference.
  if (key !== undefined && (!key || key.startsWith("!") || key.includes("$")))
    throw new Error()
  let browser: string | undefined
  let seq = 0
  let pending: { id: number; answer: (value: string) => void } | undefined
  let showedDeviceCode = false
  const showBrowser = (pasteCode: boolean) => {
    if (browser)
      out({
        type: "step",
        step: { kind: "open_page", url: browser, pasteCode },
      })
  }

  const manual = async (prompt: Prompt) => {
    const life = prompt.signal
      ? AbortSignal.any([signal, prompt.signal])
      : signal
    life.throwIfAborted()
    if (pending) throw new Error()
    const id = ++seq
    const result = Promise.withResolvers<string>()
    const withdraw = () => result.reject(new Error())
    life.addEventListener("abort", withdraw, { once: true })
    try {
      pending = { id, answer: result.resolve }
      out({ type: "manual", id })
      showBrowser(true)
      return await result.promise
    } finally {
      life.removeEventListener("abort", withdraw)
      pending = undefined
      out({ type: "manual", id: null })
      if (!signal.aborted) {
        showBrowser(false)
        out({
          type: "step",
          step: { kind: "progress", text: "Completing sign-in…" },
        })
      }
    }
  }

  const notify: Notify = (event) => {
    if (signal.aborted) return
    // Provider diagnostics can contain HTTP bodies or credentials. Only
    // challenge fields, not messages, instructions or exceptions, cross.
    if (event.type === "auth_url" && request.method === "browser" && !browser) {
      browser = publicUrl(event.url).href
      showBrowser(!!pending)
    }
    if (
      event.type === "device_code" &&
      request.method === "device_code" &&
      !showedDeviceCode
    ) {
      const url = publicUrl(event.verificationUri)
      showedDeviceCode = true
      out({
        type: "step",
        step: {
          kind: "enter_code",
          url: url.href,
          site: url.hostname,
          code: event.userCode,
        },
      })
    }
  }

  const interaction: Interaction = {
    signal,
    notify,
    async prompt(prompt) {
      signal.throwIfAborted()
      prompt.signal?.throwIfAborted()
      switch (prompt.type) {
        case "select":
          return chosenOption(provider, request.method, prompt)
        case "text":
          if (provider === "github-copilot" && request.method === "device_code")
            return "" // public github.com
          break
        case "secret": {
          if (key === undefined) break
          const value = key
          key = undefined
          return value
        }
        case "manual_code":
          if (request.method === "browser") return manual(prompt)
          break
      }
      throw new Error()
    },
  }
  return {
    interaction,
    answer(id: number, value: string) {
      if (pending?.id !== id || signal.aborted) return
      pending.answer(value)
    },
  }
}

async function execute(
  sdk: AuthSdk,
  dir: string,
  command: AuthRequest,
  signal: AbortSignal,
  out: Output,
  setAnswer: (answer: (id: number, value: string) => void) => void
): Promise<AuthOutput> {
  if (command.type === "providers")
    return { type: "success", providers: await list(sdk, dir) }
  if (command.type === "models")
    return {
      type: "success",
      // Claude Code's models, which only its own login gates (adr/0012).
      models: [
        ...(await sdk.getAvailable()),
        ...claudeCodeModels(sdk.getModels("anthropic")),
      ].map(runtimeModel),
    }
  try {
    const { provider } = command
    if (command.type === "logout") await sdk.logout(provider, { signal })
    else {
      const { request } = command
      const info = sdk.getProviders().find(({ id }) => id === provider)
      if (!info || !methods(info).includes(request.method)) throw new Error()
      const bridge = loginInteraction(provider, request, signal, out)
      setAnswer(bridge.answer)
      await sdk.login(
        provider,
        request.method === "api_key" ? "api_key" : "oauth",
        bridge.interaction,
        {
          agentName: "blade-instruments-workbench",
          getDeviceId: () => deviceId(dir),
        }
      )
      rememberMethod(dir, provider, request.method)
    }
    return { type: "success" }
  } finally {
    await sdk.settleCredentialWrites()
  }
}

/** Read answers concurrently with login; on EOF abort, then let SDK writes settle. */
export async function serveAuth(
  sdk: AuthSdk,
  dir: string,
  stdin: AsyncIterable<Uint8Array>,
  out: Output
) {
  const abort = new AbortController()
  const lines = authLines()
  let answer: ((id: number, value: string) => void) | undefined
  let action: Promise<void> | undefined
  try {
    for await (const bytes of stdin) {
      for (const line of lines(bytes)) {
        const message = JSON.parse(line) as AuthInput
        if (message.type === "answer") answer?.(message.id, message.value)
        else if (!action)
          action = execute(sdk, dir, message, abort.signal, out, (send) => {
            answer = send
          }).then(out, () => out({ type: "failure" }))
      }
    }
  } finally {
    abort.abort()
    await action
  }
}
