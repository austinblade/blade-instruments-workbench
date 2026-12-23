import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { foldEvents } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for Named Agents at the `@host` Seam. A Named Agent is a folder
 * with an AGENT.md, written where the Host, a Project or I keep it. What a
 * Session is started as is checked twice: as a Client lists it, and as its
 * Agent was given it.
 */

const projectPath = (name: string) => `~/${name}`
export const hostFolder = () => join(world().stateDir, "agents")
const projectFolder = (project: string) =>
  join(world().project(projectPath(project)), ".agents/agents")

/** A Model by the name a Scenario calls it: "Claude Opus" is claude-opus. */
const modelId = (name: string) => name.toLowerCase().replaceAll(" ", "-")

/** Write the Named Agent `name` into `folder`, with its frontmatter `fields`. */
export function writeAgent(
  folder: string,
  name: string,
  fields: string[] = []
) {
  const at = join(folder, name)
  mkdirSync(at, { recursive: true })
  writeFileSync(
    join(at, "AGENT.md"),
    ["---", `name: ${name}`, ...fields, "---", instructions(name), ""].join(
      "\n"
    )
  )
}
export const described = (name: string) => `description: ${name}'s work`
const instructions = (name: string) => `Work as ${name} works.`

/** Anthropic is signed in, and offers Claude Sonnet and Claude Opus. */
async function signedIn() {
  const w = world()
  if ((await w.runtime.models()).length > 0) return
  w.runtime.offers("anthropic", [
    { id: "claude-sonnet", name: "Claude Sonnet" },
    { id: "claude-opus", name: "Claude Opus" },
  ])
  await w.runtime.signIn(
    "anthropic",
    { method: "api_key", key: "sk-ant-test" },
    () => {}
  ).finished
}

/** Start a Session in `project` as the Named Agent `agent`, on `model`. */
async function startAs(agent: string, model?: string, project = "tally") {
  const w = world()
  if (model) await signedIn()
  w.project(projectPath(project))
  const choice = model
    ? { providerId: "anthropic", modelId: modelId(model), thinking: "medium" }
    : undefined
  w.sessionId = await (
    await w.mine()
  ).open(projectPath(project), choice as never, undefined, agent)
  return w.sessionId
}

/** Whether a Session in `project` can start as `agent`, and from where. */
async function canStart(project: string, agent: string) {
  world().project(projectPath(project))
  const mine = await world().mine()
  const listed = await mine.listProjectAgents(projectPath(project))
  const opened = await startAs(agent, undefined, project).then(
    () => true,
    () => false
  )
  return { listed: listed.filter((a) => a.name === agent), opened }
}

const summary = async (id: string) =>
  (await (await world().mine()).listSessions()).find((s) => s.id === id)

const runsOn = async (id: string) =>
  foldEvents((await world().eventLog(id)).map((l) => l.event)).model

export const agentSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the Host has the Agent {string}", (name: string) =>
    writeAgent(hostFolder(), name, [described(name)])
  )

  step("{string} has the Agent {string}", (project: string, name: string) =>
    writeAgent(projectFolder(project), name, [described(name)])
  )

  step(
    "the Host has the Agent {string} on {string} at {string}",
    (name: string, model: string, thinking: string) =>
      writeAgent(hostFolder(), name, [
        described(name),
        `model: anthropic/${modelId(model)}`,
        `thinking: ${thinking}`,
      ])
  )

  step("the Host has the Agent {string} with no Model", (name: string) =>
    writeAgent(hostFolder(), name, [described(name)])
  )

  step(
    "the Host has the Agent {string}, whose tools only read",
    (name: string) =>
      writeAgent(hostFolder(), name, [described(name), "tools: read, search"])
  )

  step(
    "the Host has the Agent {string}, whose AGENT.md has the key {string}",
    (name: string, key: string) =>
      writeAgent(hostFolder(), name, [described(name), `${key}: x`])
  )

  step(
    "the Host has the Agent {string}, whose AGENT.md has no description",
    (name: string) => writeAgent(hostFolder(), name)
  )

  step(
    "I have the Agent {string} in my home folder's .pi/agent/agents",
    (name: string) =>
      writeAgent(join(world().home, ".pi/agent/agents"), name, [
        described(name),
      ])
  )

  step("a Session started as {string}", async (name: string) => {
    writeAgent(hostFolder(), name, [described(name)])
    await startAs(name)
  })

  // ---- When ----------------------------------------------------------------

  step("I start a Session as {string}", (name: string) => startAs(name))

  step(
    "I start a Session as {string} on {string}",
    (name: string, model: string) => startAs(name, model)
  )

  step("I clone the Session started as {string}", async (_name: string) => {
    const w = world()
    w.otherSessionId = w.session()
    w.sessionId = await (await w.mine()).cloneSession(w.otherSessionId)
  })

  // ---- Then ----------------------------------------------------------------

  step("the Session runs on {string}", async (model: string) => {
    expect((await runsOn(world().session()))?.modelId).toBe(modelId(model))
  })

  step(
    "the Session's Agent follows the instructions of {string}",
    (name: string) => {
      const w = world()
      expect(w.runtime.agents.get(w.session())).toMatchObject({
        name,
        instructions: instructions(name),
      })
    }
  )

  step("the Session's Agent can't change a file", () => {
    const w = world()
    const tools = w.runtime.agents.get(w.session())?.tools
    expect(tools).toBeDefined()
    expect(tools).not.toContain("change")
  })

  step(
    ["the Session's Agent is {string}", "the Clone's Agent is {string}"],
    async (name: string) => {
      const w = world()
      await expect
        .poll(() => w.runtime.agents.get(w.session())?.name)
        .toBe(name)
      expect((await summary(w.session()))?.agent).toBe(name)
    }
  )

  step(
    "a Session in {string} can start as {string} once, from {string}",
    async (project: string, name: string, from: string) => {
      const { listed, opened } = await canStart(project, name)
      expect(listed.map((a) => a.from)).toEqual([
        from === "Workbench" ? "host" : "project",
      ])
      expect(opened).toBe(true)
    }
  )

  step(
    [
      "a Session can't start as {string}",
      "a Session in {string} can't start as {string}",
    ],
    async (...names: string[]) => {
      const [project, name] = names.length === 2 ? names : ["tally", names[0]!]
      expect(await canStart(project!, name!)).toEqual({
        listed: [],
        opened: false,
      })
    }
  )
}
