import type { ModelChoice, ThinkingLevel } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features"
import { modelId, type Offer } from "../fake-models"
import { world } from "../world"

/*
 * Steps for choosing a Model, at the `@web` Seam: the model and thinking
 * pickers and the usage readout as a person uses them, over a Host whose
 * providers offer the Models a Scenario says.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** A provider's id on the fake Host, from its name. */
const providerId = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-")

/** A Model's key, provider/id, as the pickers name it. */
const key = (provider: string, model: string) =>
  `${providerId(provider)}/${modelId(model)}`

/** Signed in to exactly these providers, each offering what is given. */
function signedIn(offers: Record<string, Offer[]>) {
  const { host } = world()
  host.accounts.signOutAll()
  for (const [name, models] of Object.entries(offers)) {
    host.accounts.signedInTo(name)
    host.models.offers(providerId(name), models)
  }
}

/** A Session open as the Document, on `model` if given. */
async function sessionOn(model?: ModelChoice) {
  const w = world()
  if (w.sessionId) return
  w.sessionId = w.host.openSession("~/dev/tally", model)
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

async function openPicker() {
  const { workbench } = world()
  await sessionOn()
  await poll(() => workbench.modelShown).toBeTruthy()
  await workbench.openModelPicker()
  await poll(() => workbench.modelMenuOpen).toBe(true)
}

const OPUS = [{ name: "Claude Opus 5.5" }, { name: "Claude Opus 5" }]

export const modelSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("only {string} is signed in", (name: string) => {
    signedIn({
      [name]: [{ name: "Claude Opus 5.5" }, { name: "Claude Sonnet 5.5" }],
    })
  })

  step(
    "{string} and {string} each offer an older {string} model",
    (first: string, second: string) => {
      signedIn({ [first]: OPUS, [second]: [...OPUS, { name: "GPT 5" }] })
    }
  )

  step(
    "{string} and {string} are signed in, each offering {string}",
    (first: string, second: string, model: string) => {
      signedIn({ [first]: [{ name: model }], [second]: [{ name: model }] })
    }
  )

  step(
    "{string} offers newer and older versions of a model",
    (name: string) => {
      signedIn({
        [name]: [
          ...OPUS,
          { name: "Claude Sonnet 5.5" },
          { name: "Claude Sonnet 4.5" },
        ],
      })
      world().scenario = { provider: name, current: "Claude Sonnet 4.5" }
    }
  )

  step(
    "the selected model supports {string} thinking",
    async (level: string) => {
      signedIn({
        Anthropic: [
          { name: "Claude Opus 5.5" },
          { name: "Claude Haiku 3", thinking: ["off"] },
        ],
      })
      await sessionOn({
        providerId: "anthropic",
        modelId: modelId("Claude Opus 5.5"),
        thinking: level as ThinkingLevel,
      })
      await poll(() => world().workbench.thinkingShown).toBe(level)
    }
  )

  step(
    "the Session has used {int} percent of its context and cost {currency}",
    async (context: number, cost: { value: number }) => {
      await sessionOn()
      world().host.reportUsage(world().sessionId!, {
        context,
        cost: cost.value,
      })
    }
  )

  step("the Host has not reported usage for the Session", sessionOn)

  // ---- When ----------------------------------------------------------------

  step("I open the model picker", openPicker)

  step("I search for {string} in the model picker", async (query: string) => {
    await openPicker()
    await world().workbench.searchModels(query)
  })

  step("I browse its models without searching", async () => {
    const { scenario } = world()
    const [provider, model] = [scenario!.provider, scenario!.current]
    await sessionOn({
      providerId: providerId(provider),
      modelId: modelId(model),
      thinking: "medium",
    })
    await openPicker()
  })

  step(
    "I choose a model that only supports {string}",
    async (_level: string) => {
      await openPicker()
      await world().workbench.chooseModel(key("Anthropic", "Claude Haiku 3"))
    }
  )

  step("the Session's context use reaches {int} percent", (context: number) => {
    const w = world()
    w.host.reportUsage(w.sessionId!, { context, cost: 0.18 })
  })

  // ---- Then ----------------------------------------------------------------

  step("I can pick a model without opening a provider", async () => {
    const { workbench } = world()
    expect(workbench.providersListed).toEqual([])
    const sonnet = key("Anthropic", "Claude Sonnet 5.5")
    expect(workbench.modelsListed).toContain(sonnet)
    await workbench.chooseModel(sonnet)
    await poll(() => workbench.modelShown).toBe(sonnet)
  })

  step("I see the older models under their respective providers", async () => {
    await poll(() => world().workbench.modelsFound).toEqual({
      anthropic: [
        key("Anthropic", "Claude Opus 5.5"),
        key("Anthropic", "Claude Opus 5"),
      ],
      "github-copilot": [
        key("GitHub Copilot", "Claude Opus 5.5"),
        key("GitHub Copilot", "Claude Opus 5"),
      ],
    })
  })

  step(
    "{string} is offered under {string} and under {string}",
    async (model: string, first: string, second: string) => {
      const { workbench } = world()
      await poll(() => workbench.providerNamesListed).toEqual(
        expect.arrayContaining([first, second])
      )
      for (const provider of [first, second]) {
        await workbench.openProvider(providerId(provider))
        await poll(() => workbench.modelsListed).toContain(key(provider, model))
      }
    }
  )

  step("the older versions stay hidden except for my current model", () => {
    const provider = world().scenario!.provider
    expect(world().workbench.modelsListed).toEqual([
      key(provider, "Claude Opus 5.5"),
      key(provider, "Claude Sonnet 5.5"),
      key(provider, "Claude Sonnet 4.5"),
    ])
  })

  step("I can show the older versions without leaving the menu", async () => {
    const { workbench, scenario } = world()
    await workbench.showOlderVersions()
    expect(workbench.modelMenuOpen).toBe(true)
    await poll(() => workbench.modelsListed).toContain(
      key(scenario!.provider, "Claude Opus 5")
    )
  })

  step("the thinking level is {string}", async (level: string) => {
    await poll(() => world().workbench.thinkingShown).toBe(level)
  })

  step("the model picker offers no thinking", async () => {
    const { workbench } = world()
    // Choosing the Model closed the menu: open it again once it has.
    await poll(() => workbench.modelMenuOpen).toBe(false)
    await workbench.openModelPicker()
    await poll(() => workbench.modelMenuOpen).toBe(true)
    expect(workbench.thinkingOffered).toEqual([])
    expect(workbench.modelPickerText).not.toContain("off")
  })

  step(
    "I press ← and ↵ on {string} thinking in the model picker",
    async (level: string) => {
      const { workbench } = world()
      await workbench.openModelPicker()
      await workbench.pressOnThinking(level, "{ArrowLeft}{Enter}")
    }
  )

  step(
    "I choose {string} thinking in the model picker",
    async (level: string) => {
      const { workbench } = world()
      await workbench.openModelPicker()
      await workbench.chooseThinking(level)
    }
  )

  step("the model picker is still open", () => {
    expect(world().workbench.modelMenuOpen).toBe(true)
  })

  step(
    "I see {string} and {string} below the Composer",
    async (context: string, cost: string) => {
      await poll(() => world().workbench.usage).toMatchObject({
        context,
        cost,
        warning: false,
      })
    }
  )

  step("{string} is shown as a warning", async (context: string) => {
    await poll(() => world().workbench.usage).toMatchObject({
      context,
      warning: true,
    })
  })

  step("the usage readout is absent", async () => {
    const { workbench } = world()
    await poll(() => workbench.sessionOpen).toBe(true)
    expect(workbench.usage).toBeUndefined()
  })
}
