import type { Model } from "@workbench/host-api"
import { expect, test } from "vitest"

import { byProvider, olderVersions, search } from "./model-catalog"

const model = (providerId: string, name: string): Model => ({
  providerId,
  id: name.toLowerCase().replaceAll(" ", "-"),
  name,
  thinking: ["off"],
  images: true,
})

const models = [
  model("anthropic", "Claude Opus 5.5"),
  model("anthropic", "Claude Opus 5"),
  model("anthropic", "Claude Sonnet 5.5"),
  model("anthropic", "Claude Sonnet 4.5"),
  model("github-copilot", "Claude Opus 5"),
  model("github-copilot", "GPT Auto"),
]

test("groups by provider, in the order each first appears", () => {
  expect(
    byProvider(models).map((g) => [g.providerId, g.models.length])
  ).toEqual([
    ["anthropic", 4],
    ["github-copilot", 2],
  ])
})

test("a search matches every word of the name, in any order or case", () => {
  expect(search(models, "opus CLAUDE").map((m) => m.providerId)).toEqual([
    "anthropic",
    "anthropic",
    "github-copilot",
  ])
})

test("an older version is one its family has a newer version of, within its provider", () => {
  expect([...olderVersions(models)]).toEqual([
    "anthropic/claude-opus-5",
    "anthropic/claude-sonnet-4.5",
  ])
})
