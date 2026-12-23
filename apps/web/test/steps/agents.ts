import type { AgentOffer } from "@workbench/host-api"
import { userEvent } from "vitest/browser"
import { expect } from "vitest"

import type { Steps } from "../features"
import { described } from "../fake-agents"
import { modelId } from "../fake-models"
import { world } from "../world"

/*
 * Steps for Named Agents at the `@web` Seam: the Agent picker in the New
 * Session tray, a Session's Agent in the Rail and its Composer, and Agents
 * in Settings, over a Host whose Named Agents a Scenario says. Each one's
 * description is "<name>'s work".
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const OFFERS: Record<string, AgentOffer> = {
  "offered to start": "start",
  "offered to delegate to": "delegate",
  "offered to start and to delegate to": "both",
}

const frontDoor = () =>
  document.querySelector<HTMLElement>("[data-document=front-door]")

/** The rows of the open Agent picker: each one's name and where it's from. */
const pickerRows = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      "[data-agent-menu] [role=menuitemcheckbox]"
    ),
  ].map((row) => ({
    name: row.querySelector("[data-agent-name]")?.textContent ?? "",
    from: row.dataset.agentFrom ?? "",
    says: row.querySelector("[data-agent-description]")?.textContent ?? "",
  }))

const picker = () => document.querySelector<HTMLElement>("[data-agent-picker]")

/** The front door, open on the Project `project`, as its latest. */
async function startNewSession(project = "tally") {
  const { host, workbench, client } = world()
  host.namedSession(`~/${project}`, `Earlier in ${project}`)
  await workbench.start(client, "/")
  await poll(() => frontDoor()).toBeTruthy()
}

async function openPicker() {
  await poll(() => picker()).toBeTruthy()
  await userEvent.click(picker()!)
  await poll(() => document.querySelector("[data-agent-menu]") !== null).toBe(
    true
  )
}

/** A Session open as the Document, started as `agent` if given. */
async function startedAs(agent?: string) {
  const w = world()
  w.sessionId = w.host.openSession("~/tally", undefined, undefined, agent)
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

const railTag = () =>
  document.querySelector<HTMLElement>(
    `[data-session="${world().sessionId}"] [data-session-agent]`
  )

export const agentSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  for (const [said, offered] of Object.entries(OFFERS)) {
    step(`the Host has the Agent {string}, ${said}`, (name: string) =>
      world().host.agents.hostHas(name, offered)
    )
    step(
      `{string} has the Agent {string}, ${said}`,
      (project: string, name: string) =>
        world().host.agents.projectHas(
          `${world().host.home}/${project}`,
          name,
          offered
        )
    )
  }

  step(
    "the Host has the Agent {string} on {string} at {string}",
    (name: string, model: string, thinking: string) => {
      const { host } = world()
      host.accounts.signedInTo("Anthropic")
      host.models.offers("anthropic", [
        { name: "Claude Sonnet 5.5" },
        { name: model },
      ])
      host.agents.hostHas(name, "both", {
        model: { providerId: "anthropic", modelId: modelId(model) },
        thinking: thinking as never,
      })
    }
  )

  step(
    "the Host has the Agent {string}, whose AGENT.md has the key {string}",
    (name: string, key: string) =>
      world().host.agents.hostHasBroken(name, { kind: "unknown_key", key })
  )

  step("the Host has no Agents", () => {})

  step("a Session started as {string}", (name: string) => startedAs(name))
  step("a Session started as the Default Agent", () => startedAs())

  // ---- When ----------------------------------------------------------------

  step("I start a new Session", () => startNewSession())
  step("I start a new Session in {string}", startNewSession)

  step("I choose {string} in the Agent picker", async (name: string) => {
    if (!frontDoor()) await startNewSession()
    await openPicker()
    await poll(() => pickerRows().map((r) => r.name)).toContain(name)
    await userEvent.click(
      document.querySelector<HTMLElement>(
        `[data-agent-menu] [data-agent="${name}"]`
      )!
    )
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Agent picker offers {string}, {string} from {string} and {string} from the Workbench",
    async (first: string, second: string, from: string, third: string) => {
      await openPicker()
      await poll(() =>
        pickerRows().map(({ name, from }) => [name, from])
      ).toEqual([
        [first, ""],
        [second, "project"],
        [third, "host"],
      ])
      expect(from).toBe("tally")
    }
  )

  step("each Agent shows its description", () => {
    for (const { name, says } of pickerRows().slice(1))
      expect(says).toBe(described(name))
  })

  step("the Agent picker doesn't offer {string}", async (name: string) => {
    await openPicker()
    expect(pickerRows().map((r) => r.name)).not.toContain(name)
  })

  step("the Agent picker reads {string}", async (name: string) => {
    await poll(() => picker()?.textContent).toBe(name)
  })

  step("the Model reads {string}, as the Agent's", async (model: string) => {
    const { workbench } = world()
    await poll(() => workbench.modelShown).toBe(`anthropic/${modelId(model)}`)
    expect(document.querySelector("[data-model-from]")?.textContent).toMatch(
      /’s$/
    )
  })

  step("its row in the Rail is tagged {string}", async (name: string) => {
    await poll(() => railTag()?.textContent).toBe(name)
  })

  step("its row in the Rail has no Agent tag", async () => {
    await poll(() =>
      document.querySelector(`[data-session="${world().sessionId}"]`)
    ).toBeTruthy()
    expect(railTag()).toBeNull()
  })

  // How it asks, before the hint of what @ and / do.
  step("its Composer asks {string}", async (text: string) => {
    await poll(
      () =>
        document
          .querySelector<HTMLTextAreaElement>(
            "[data-document=session] textarea[aria-label=Prompt]"
          )
          ?.placeholder.split(" @ ")[0]
    ).toBe(text)
  })

  step(
    ["{string} is marked {string} and {string}", "{string} is marked {string}"],
    async (name: string, ...offers: string[]) => {
      await poll(() => world().workbench.settings.agentOffers[name]).toEqual(
        offers
      )
    }
  )

  step("I see the Host's agents folder", async () => {
    const { workbench, host } = world()
    await poll(() => workbench.settings.agentsFolder).toBe(host.agents.folder)
  })
}
