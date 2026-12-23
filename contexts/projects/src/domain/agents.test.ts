import { describe, expect, it } from "vitest"

import { folderAgents, offeredAgents, readAgent } from "./agents.ts"

const file = (folder: string, text: string) => ({
  folder,
  path: `${folder}/AGENT.md`,
  text,
})
const agent = (name: string, fields: string[] = [], body = "Work well.") =>
  file(
    `/agents/${name}`,
    [
      "---",
      `name: ${name}`,
      `description: ${name}'s work`,
      ...fields,
      "---",
      body,
    ].join("\n")
  )

describe("readAgent", () => {
  it("reads how it runs, and its instructions", () => {
    const read = readAgent(
      agent(
        "designer",
        [
          "model: anthropic/claude-opus-5-5",
          "thinking: high",
          "tools: [read, search]",
          "offered: start",
          "time-limit: 10m",
        ],
        "Design in Blade Instruments UI.\n"
      )
    )
    expect(read).toEqual({
      name: "designer",
      description: "designer's work",
      model: { providerId: "anthropic", modelId: "claude-opus-5-5" },
      thinking: "high",
      tools: ["read", "search"],
      offered: "start",
      timeLimit: 600,
      path: "/agents/designer/AGENT.md",
      instructions: "Design in Blade Instruments UI.",
    })
  })

  it("is offered for both, and runs as it's told otherwise, when it says nothing", () => {
    const read = readAgent(agent("scout"))
    expect(read.offered).toBe("both")
    expect(read).not.toHaveProperty("model")
    expect(read).not.toHaveProperty("tools")
    expect(read).not.toHaveProperty("problem")
  })

  it("keeps a model id with slashes in it", () => {
    expect(readAgent(agent("r", ["model: openrouter/a/b"])).model).toEqual({
      providerId: "openrouter",
      modelId: "a/b",
    })
  })

  it("is named for its folder unless it names itself", () => {
    const read = readAgent(file("/agents/scout", "---\ndescription: d\n---\n"))
    expect(read.name).toBe("scout")
  })

  it("has a problem with a key Named Agents don't have", () => {
    expect(
      readAgent(agent("walkthrough", ["surface: canvas"])).problem
    ).toEqual({ kind: "unknown_key", key: "surface" })
  })

  it.each([
    ["model: opus"],
    ["thinking: lots"],
    ["tools: read, fly"],
    ["offered: sometimes"],
    ["time-limit: 10"],
  ])("has a problem with a value its key can't take: %s", (field) => {
    expect(readAgent(agent("x", [field])).problem).toEqual({
      kind: "bad_value",
      key: field.split(":")[0],
    })
  })

  it("has a problem without a description", () => {
    expect(
      readAgent(file("/agents/ship-it", "---\nname: ship-it\n---\n")).problem
    ).toEqual({ kind: "no_description" })
  })

  it("can't take the Default Agent's name", () => {
    expect(readAgent(agent("default")).problem).toEqual({
      kind: "bad_value",
      key: "name",
    })
  })
})

describe("folderAgents", () => {
  it("lists by name, problems included", () => {
    const listed = folderAgents([agent("worker"), agent("bad", ["surface: x"])])
    expect(listed.map((a) => [a.name, !!a.problem])).toEqual([
      ["bad", true],
      ["worker", false],
    ])
  })
})

describe("offeredAgents", () => {
  it("offers the Host's and the Project's, the Project's winning a name", () => {
    const offered = offeredAgents(
      [agent("reviewer"), agent("scout")],
      [agent("reviewer", ["thinking: high"])]
    )
    expect(offered.map((a) => [a.name, a.from, a.thinking])).toEqual([
      ["reviewer", "project", "high"],
      ["scout", "host", undefined],
    ])
  })

  it("doesn't offer one with a problem", () => {
    expect(offeredAgents([agent("bad", ["surface: x"])], [])).toEqual([])
  })
})
