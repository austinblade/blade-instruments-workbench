import type { SignInMethod } from "./port.ts"

/*
 * The Fake Runtime's Model Providers: as many as a real catalogue has (43),
 * the popular five first. Their ids are the Fake Runtime's own.
 */

export type FakeProvider = {
  id: string
  name: string
  methods: SignInMethod[]
  popular: boolean
}

const POPULAR: [string, SignInMethod[]][] = [
  ["Anthropic", ["api_key", "browser"]],
  ["OpenAI", ["api_key", "browser"]],
  ["GitHub Copilot", ["device_code"]],
  ["Google", ["api_key", "browser"]],
  ["OpenRouter", ["api_key"]],
]

const REST = [
  "AI21 Labs",
  "Alibaba Cloud",
  "Amazon Bedrock",
  "Azure OpenAI",
  "Baseten",
  "Cerebras",
  "Cloudflare Workers AI",
  "Cohere",
  "DeepInfra",
  "DeepSeek",
  "Fireworks AI",
  "Friendli",
  "GitHub Models",
  "Google Vertex AI",
  "Groq",
  "Hugging Face",
  "Hyperbolic",
  "Inception",
  "Lambda",
  "LM Studio",
  "Mistral",
  "Moonshot AI",
  "Nebius",
  "Novita AI",
  "NVIDIA NIM",
  "Ollama",
  "Perplexity",
  "Replicate",
  "SambaNova",
  "Scaleway",
  "Together AI",
  "Upstage",
  "Venice",
  "Vercel AI Gateway",
  "xAI",
  "Z.ai",
  "Zhipu AI",
  "01.AI",
]

const idOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

export const FAKE_PROVIDERS: readonly FakeProvider[] = [
  ...POPULAR.map(([name, methods]) => ({
    id: idOf(name),
    name,
    methods,
    popular: true,
  })),
  ...REST.map((name) => ({
    id: idOf(name),
    name,
    methods: ["api_key"] as SignInMethod[],
    popular: false,
  })),
]

/** The code a device code Sign-in asks the person to enter. */
export const FAKE_DEVICE_CODE = "WDJB-MJHT"
