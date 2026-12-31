import { expect, test } from "vitest"

import { sitesFor } from "./sites.ts"

const signedIn = (id: string, name: string) => ({ id, name })

test("a provider is reached for its models and to keep its sign-in", () => {
  expect(sitesFor({ providers: [signedIn("anthropic", "Anthropic")] })).toEqual(
    [
      { host: "api.anthropic.com", for: "Anthropic" },
      { host: "platform.claude.com", for: "Anthropic" },
    ]
  )
  expect(
    sitesFor({ providers: [signedIn("openai-codex", "ChatGPT Plus/Pro")] })
  ).toEqual([
    { host: "chatgpt.com", for: "ChatGPT Plus/Pro" },
    { host: "auth.openai.com", for: "ChatGPT Plus/Pro" },
  ])
})

test("Claude Code reaches Anthropic's API with a stand-in for its token, and needs no sign-in host", () => {
  expect(
    sitesFor({ providers: [signedIn("claude-bridge", "Claude Code")] })
  ).toEqual([{ host: "api.anthropic.com", for: "Claude Code", standIn: true }])
})

test("each signed-in provider's Sites, in order, each host once per provider", () => {
  const sites = sitesFor({
    providers: [
      signedIn("openai", "OpenAI"),
      signedIn("github-copilot", "GitHub Copilot"),
    ],
  })
  expect(sites).toEqual([
    { host: "api.openai.com", for: "OpenAI" },
    { host: "api.individual.githubcopilot.com", for: "GitHub Copilot" },
    { host: "github.com", for: "GitHub Copilot" },
    { host: "api.github.com", for: "GitHub Copilot" },
  ])
})

test("a provider whose hosts the adapter doesn't know is reached nowhere", () => {
  expect(sitesFor({ providers: [signedIn("somewhere-new", "New")] })).toEqual(
    []
  )
})

test("the local model is reached on its port", () => {
  expect(
    sitesFor({
      providers: [],
      localModel: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen" },
    })
  ).toEqual([{ host: "localhost", port: 11434, for: "Local model" }])
})
