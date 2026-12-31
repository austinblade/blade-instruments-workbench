import type {
  Command,
  HostMessage,
  ModelProvider,
  SignIn,
  SignInMethod,
  SignInStep,
  SignInUsing,
} from "@workbench/host-api"

/*
 * The fake Host's Accounts (fake-host.ts): as many Model Providers as a real
 * catalogue has, the popular six first, and Sign-ins scripted as the Fake
 * Runtime scripts its own. An API key signs in at once; the browser opens a
 * page and signs in on a pasted code; a device code shows "WDJB-MJHT" and
 * waits. The Host starts signed in to Anthropic, as a Host that was set up.
 */

const POPULAR: [string, SignInMethod[]][] = [
  ["Anthropic", ["api_key", "browser"]],
  ["OpenAI", ["api_key", "browser"]],
  ["GitHub Copilot", ["device_code"]],
  ["Google", ["api_key", "browser"]],
  ["OpenRouter", ["api_key"]],
  ["Claude Code", ["browser", "api_key"]],
]

/** What a provider calls the key it takes, if not an API key. */
const KEY_NAMES: Record<string, string> = { "Claude Code": "token" }

const REST = `AI21 Labs, Alibaba Cloud, Amazon Bedrock, Azure OpenAI, Baseten,
  Cerebras, Cloudflare Workers AI, Cohere, DeepInfra, DeepSeek, Fireworks AI,
  Friendli, GitHub Models, Google Vertex AI, Groq, Hugging Face, Hyperbolic,
  Inception, Lambda, LM Studio, Mistral, Moonshot AI, Nebius, Novita AI,
  NVIDIA NIM, Ollama, Perplexity, Replicate, SambaNova, Scaleway, Together AI,
  Upstage, Venice, Vercel AI Gateway, xAI, Z.ai, Zhipu AI, 01.AI`
  .split(",")
  .map((name) => name.trim())

const idOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

const catalogue = (): ModelProvider[] => [
  ...POPULAR.map(([name, methods]) => ({
    id: idOf(name),
    name,
    methods,
    popular: true,
    account: null,
    ...(KEY_NAMES[name] && { keyName: KEY_NAMES[name] }),
  })),
  ...REST.map((name) => ({
    id: idOf(name),
    name,
    methods: ["api_key" as const],
    popular: false,
    account: null,
  })),
]

type Send = (message: HostMessage) => void

export class FakeAccounts {
  private providers = catalogue()
  private readonly signIns = new Map<string, { signIn: SignIn; send: Send }>()
  private readonly broadcast: () => void
  private ids = 0

  /** `broadcast` tells every Client the list again. */
  constructor(broadcast: () => void) {
    this.broadcast = broadcast
    this.account("Anthropic", "api_key")
  }

  get list() {
    return this.providers.map((p) => ({ ...p }))
  }

  /** Signed out of every Model Provider. */
  signOutAll() {
    this.providers = this.providers.map((p) => ({ ...p, account: null }))
    this.broadcast()
  }

  /** The Model Provider named `name` needs `app`, which isn't installed. */
  missingApp(name: string, app: string) {
    const provider = this.named(name)
    provider.account = null
    provider.missingApp = app
    this.broadcast()
  }

  /** Signed in to the Model Provider named `name`, by its first Method. */
  signedInTo(name: string) {
    const provider = this.named(name)
    this.account(name, provider.methods[0]!)
    this.broadcast()
  }

  // ---- The Host API --------------------------------------------------------

  /** The Accounts commands, or undefined for any other. */
  run(command: Command, send: Send) {
    switch (command.type) {
      case "list_providers":
        return { providers: this.list }
      case "sign_in":
        return { signIn: this.signIn(command.provider, command.using, send) }
      case "answer_sign_in":
        this.answer(command.signInId, command.code)
        return {}
      case "cancel_sign_in":
        this.cancel(command.signInId)
        return {}
      case "sign_out":
        this.signOut(command.provider)
        return {}
    }
    return undefined
  }

  signIn(provider: string, using: SignInUsing, send: Send): SignIn {
    const found = this.find(provider)
    if (!found.methods.includes(using.method))
      throw new Error(`${found.name} can't be signed in to that way`)
    const id = `sign-in-${++this.ids}`
    const signIn: SignIn = {
      id,
      provider,
      method: using.method,
      step: { kind: "starting" },
    }
    this.signIns.set(id, { signIn, send })
    setTimeout(() => {
      if (using.method === "api_key") return this.finish(id)
      this.move(
        id,
        using.method === "browser"
          ? {
              kind: "open_page",
              url: `https://sign-in.example.com/${provider}`,
              pasteCode: true,
            }
          : {
              kind: "enter_code",
              code: "WDJB-MJHT",
              url: "https://github.com/login/device",
              site: "GitHub",
            }
      )
    }, 0)
    return signIn
  }

  answer(id: string, code: string) {
    if (code.trim()) this.finish(id)
  }

  cancel(id: string) {
    this.move(id, { kind: "cancelled" })
  }

  signOut(provider: string) {
    this.find(provider).account = null
    this.broadcast()
  }

  // ---- Behind it -------------------------------------------------------------

  private finish(id: string) {
    const kept = this.signIns.get(id)
    if (!kept) return
    this.account(this.find(kept.signIn.provider).name, kept.signIn.method)
    this.broadcast()
    this.move(id, { kind: "signed_in" })
  }

  private move(id: string, step: SignInStep) {
    const kept = this.signIns.get(id)
    if (!kept) throw new Error(`There is no Sign-in ${id} under way`)
    kept.signIn = { ...kept.signIn, step }
    kept.send({ type: "sign_in", signIn: kept.signIn })
    if (["signed_in", "failed", "cancelled"].includes(step.kind))
      this.signIns.delete(id)
  }

  private account(name: string, method: SignInMethod) {
    this.named(name).account = { method }
  }

  private named(name: string) {
    const provider = this.providers.find((p) => p.name === name)
    if (!provider) throw new Error(`No Model Provider "${name}"`)
    return provider
  }

  private find(id: string) {
    const provider = this.providers.find((p) => p.id === id)
    if (!provider) throw new Error(`No Model Provider ${id}`)
    return provider
  }
}
