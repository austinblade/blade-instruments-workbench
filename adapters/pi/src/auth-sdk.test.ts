import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setImmediate } from "node:timers/promises"

import { expect, test, vi } from "vitest"

import { serveAuth, type AuthSdk } from "./auth-sdk.ts"
import { authFrame, type AuthInput, type AuthOutput } from "./auth-wire.ts"

async function connect(
  sdk: AuthSdk,
  path: string,
  request: AuthInput,
  follow?: (message: AuthOutput) => AuthInput | undefined
) {
  const out: AuthOutput[] = []
  const input = new (await import("node:stream")).PassThrough()
  const run = serveAuth(sdk, path, input, (message) => {
    out.push(message)
    if (message.type === "success" || message.type === "failure") input.end()
    else {
      const answer = follow?.(message)
      if (answer) input.write(authFrame(answer))
    }
  })
  input.write(authFrame(request))
  return { out, run, end: () => input.end() }
}

async function setup(use: (sdk: AuthSdk, path: string) => Promise<void>) {
  const path = mkdtempSync(join(tmpdir(), "workbench-auth-sdk-"))
  const sdk: AuthSdk = {
    getProviders: () => [
      {
        id: "anthropic",
        name: "Anthropic",
        auth: { apiKey: { login() {} }, oauth: {} },
      },
      { id: "openai-codex", name: "OpenAI Codex", auth: { oauth: {} } },
      { id: "github-copilot", name: "GitHub Copilot", auth: { oauth: {} } },
      {
        id: "cloudflare-ai-gateway",
        name: "Cloudflare AI Gateway",
        auth: { apiKey: { login() {} } },
      },
    ],
    listCredentials: async () => [],
    getModels: () => [],
    getAvailable: async () => [
      {
        provider: "anthropic",
        id: "claude-opus-5-5",
        name: "Claude Opus 5.5",
        reasoning: true,
        thinkingLevelMap: { xhigh: "xhigh", minimal: null },
        input: ["text", "image"],
      },
      {
        provider: "anthropic",
        id: "claude-haiku-3",
        reasoning: false,
        input: ["text"],
      },
    ],
    login: vi.fn(),
    logout: vi.fn(),
    settleCredentialWrites: vi.fn(async () => {}),
  }
  try {
    await use(sdk, path)
  } finally {
    rmSync(path, { recursive: true, force: true })
  }
}

test("lists the models signed-in providers offer, with the Thinking Levels each supports and whether it sees images", () =>
  setup(async (sdk, path) => {
    const { out, run } = await connect(sdk, path, { type: "models" })
    await run
    expect(out).toEqual([
      {
        type: "success",
        models: [
          {
            providerId: "anthropic",
            id: "claude-opus-5-5",
            name: "Claude Opus 5.5",
            thinking: ["off", "low", "medium", "high", "xhigh"],
            images: true,
          },
          {
            providerId: "anthropic",
            id: "claude-haiku-3",
            name: "claude-haiku-3",
            thinking: ["off"],
            images: false,
          },
        ],
      },
    ])
  }))

test("lists Claude Code's models, from Anthropic's catalogue, after the signed-in providers' models", () =>
  setup(async (sdk, path) => {
    sdk.getAvailable = async () => []
    sdk.getModels = (provider) =>
      provider === "anthropic"
        ? [
            {
              provider: "anthropic",
              id: "claude-sonnet-5-5",
              name: "Claude Sonnet 5.5",
              input: ["text", "image"],
            },
          ]
        : []
    const { out, run } = await connect(sdk, path, { type: "models" })
    await run
    expect(out).toEqual([
      {
        type: "success",
        models: [
          {
            providerId: "claude-bridge",
            id: "claude-sonnet-5-5",
            name: "Claude Sonnet 5.5",
            thinking: ["off"],
            images: true,
          },
        ],
      },
    ])
  }))

test("only gives an API key to the SDK secret prompt and discards errors and progress from the provider", () =>
  setup(async (sdk, path) => {
    const key = "fake-secret"
    const supplied = vi.fn()
    sdk.login = async (provider, method, interaction) => {
      supplied(
        provider,
        method,
        await interaction.prompt({ type: "secret", message: "Key" })
      )
      interaction.notify({ type: "progress", message: key })
      throw new Error(key)
    }
    const { out, run } = await connect(sdk, path, {
      type: "login",
      provider: "anthropic",
      request: { method: "api_key", key },
    })
    await run
    expect(out.at(-1)).toEqual({ type: "failure" })
    expect(JSON.stringify(out)).not.toContain(key)
    expect(supplied).toHaveBeenCalledExactlyOnceWith(
      "anthropic",
      "api_key",
      key
    )
    expect(sdk.settleCredentialWrites).toHaveBeenCalledOnce()
  }))

test("never treats a command reference as a literal API key", () =>
  setup(async (sdk, path) => {
    const { out, run } = await connect(sdk, path, {
      type: "login",
      provider: "anthropic",
      request: { method: "api_key", key: "!not-a-key" },
    })
    await run
    expect(out.at(-1)).toEqual({ type: "failure" })
    expect(sdk.login).not.toHaveBeenCalled()
  }))

test("offers a browser URL and accepts a pasted code while dropping the credential result", () =>
  setup(async (sdk, path) => {
    sdk.login = async (_provider, _method, interaction) => {
      expect(
        await interaction.prompt({
          type: "select",
          message: "Method",
          options: [{ id: "browser", label: "Browser" }],
        })
      ).toBe("browser")
      interaction.notify({
        type: "auth_url",
        url: "https://example.test/login",
      })
      const code = await interaction.prompt({
        type: "manual_code",
        message: "Paste code",
      })
      expect(code).toBe("entered-secret")
      return { type: "oauth", access: "stored-secret" }
    }
    const { out, run } = await connect(
      sdk,
      path,
      { type: "login", provider: "anthropic", request: { method: "browser" } },
      (message) => {
        if (message.type === "manual" && message.id !== null)
          return { type: "answer", id: message.id, value: "entered-secret" }
      }
    )
    await run
    expect(out).toContainEqual({
      type: "step",
      step: {
        kind: "open_page",
        url: "https://example.test/login",
        pasteCode: true,
      },
    })
    expect(out.at(-1)).toEqual({ type: "success" })
    expect(JSON.stringify(out)).not.toContain("secret")
  }))

test("projects a device challenge and remembers the method for a dual-flow provider", () =>
  setup(async (sdk, path) => {
    sdk.login = async (_provider, method, interaction) => {
      expect(method).toBe("oauth")
      expect(
        await interaction.prompt({
          type: "select",
          message: "Method",
          options: [
            { id: "browser", label: "Browser" },
            { id: "device_code", label: "Device code" },
          ],
        })
      ).toBe("device_code")
      interaction.notify({
        type: "device_code",
        userCode: "FAKE-1234",
        verificationUri: "https://example.test/device",
      })
      sdk.listCredentials = async () => [
        { providerId: "openai-codex", type: "oauth" },
      ]
    }
    const { out, run } = await connect(sdk, path, {
      type: "login",
      provider: "openai-codex",
      request: { method: "device_code" },
    })
    await run
    expect(out).toContainEqual({
      type: "step",
      step: {
        kind: "enter_code",
        url: "https://example.test/device",
        code: "FAKE-1234",
        site: "example.test",
      },
    })
    expect(out.at(-1)).toEqual({ type: "success" })
    const listing = await connect(sdk, path, { type: "providers" })
    await listing.run
    expect(listing.out).toEqual([
      {
        type: "success",
        providers: expect.arrayContaining([
          expect.objectContaining({
            id: "openai-codex",
            methods: ["browser", "device_code"],
            signedIn: "device_code",
          }),
          expect.objectContaining({
            id: "github-copilot",
            methods: ["device_code"],
            signedIn: null,
          }),
        ]),
      },
    ])
    expect(JSON.stringify(listing.out)).not.toContain("cloudflare-ai-gateway")
  }))

test("a browser callback withdraws the SDK paste prompt without cancelling the sign-in", () =>
  setup(async (sdk, path) => {
    sdk.login = async (_provider, _method, interaction) => {
      const callback = new AbortController()
      interaction.notify({
        type: "auth_url",
        url: "https://example.test/login",
      })
      const pasted = interaction.prompt({
        type: "manual_code",
        message: "Paste code",
        signal: callback.signal,
      })
      callback.abort()
      await expect(pasted).rejects.toThrow()
    }
    const { out, run } = await connect(sdk, path, {
      type: "login",
      provider: "anthropic",
      request: { method: "browser" },
    })
    await run
    const browserSteps = out.filter(
      (message) => message.type === "step" && message.step.kind === "open_page"
    )
    expect(browserSteps.at(-1)).toMatchObject({ step: { pasteCode: false } })
    expect(out).toContainEqual({ type: "manual", id: null })
    expect(out.at(-1)).toEqual({ type: "success" })
  }))

test("EOF aborts an outstanding SDK paste prompt and settles writes before ending", () =>
  setup(async (sdk, path) => {
    sdk.login = async (_provider, _method, interaction) => {
      await interaction.prompt({ type: "manual_code", message: "Paste code" })
    }
    const { out, run, end } = await connect(sdk, path, {
      type: "login",
      provider: "anthropic",
      request: { method: "browser" },
    })
    await setImmediate()
    end()
    await run
    expect(out).toContainEqual({ type: "manual", id: null })
    expect(out.at(-1)).toEqual({ type: "failure" })
    expect(sdk.settleCredentialWrites).toHaveBeenCalledOnce()
  }))
