import { describe, expect, it } from "vitest"

import { NoSuchAgent } from "./errors.ts"
import {
  agentForRuntime,
  createNamedAgents,
  modelsToTry,
} from "./named-agents.ts"
import type { SessionAgent } from "./ports/index.ts"

const agent = (fields: Partial<SessionAgent> = {}): SessionAgent => ({
  name: "designer",
  description: "Designs",
  from: "host",
  offered: "both",
  path: "/agents/designer/AGENT.md",
  instructions: "Design well.",
  ...fields,
})
const sonnet = {
  providerId: "anthropic",
  modelId: "claude-sonnet",
  thinking: "low" as const,
}
const opus = { providerId: "anthropic", modelId: "claude-opus" }

describe("modelsToTry", () => {
  it("tries the Default Model for the Default Agent", () => {
    expect(modelsToTry(undefined, sonnet)).toEqual([sonnet])
    expect(modelsToTry(undefined, null)).toEqual([])
  })

  it("tries the Agent's Model, at its Thinking Level, then the Default Model", () => {
    expect(
      modelsToTry(agent({ model: opus, thinking: "high" }), sonnet)
    ).toEqual([
      { ...opus, thinking: "high" },
      { ...sonnet, thinking: "high" },
    ])
  })

  it("thinks as the Default Model does when the Agent names no Level", () => {
    expect(modelsToTry(agent({ model: opus }), sonnet)[0]).toEqual({
      ...opus,
      thinking: "low",
    })
    expect(modelsToTry(agent({ model: opus }), null)).toEqual([
      { ...opus, thinking: "medium" },
    ])
  })
})

describe("createNamedAgents", () => {
  const catalog = (agents: SessionAgent[]) => ({
    forProject: async () => agents,
  })

  it("starts as an Agent offered to start", async () => {
    const named = createNamedAgents(catalog([agent({ offered: "start" })]))
    expect((await named.toStart("/p", "designer"))?.name).toBe("designer")
    expect(await named.toStart("/p")).toBeUndefined()
  })

  it("refuses an Agent only offered to delegate to, or none at all", async () => {
    const named = createNamedAgents(catalog([agent({ offered: "delegate" })]))
    await expect(named.toStart("/p", "designer")).rejects.toThrow(NoSuchAgent)
    await expect(named.toStart("/p", "nobody")).rejects.toThrow(NoSuchAgent)
  })

  it("finds the Agent a Session is, however it is offered", async () => {
    const named = createNamedAgents(catalog([agent({ offered: "delegate" })]))
    expect((await named.of("/p", "designer"))?.name).toBe("designer")
    expect(await named.of("/p", "gone")).toBeUndefined()
  })
})

describe("agentForRuntime", () => {
  it("gives the Agent Runtime its name, instructions and Tool Kinds", () => {
    expect(agentForRuntime(agent({ tools: ["read"] }))).toEqual({
      name: "designer",
      instructions: "Design well.",
      tools: ["read"],
    })
    expect(agentForRuntime(undefined)).toBeUndefined()
  })
})
