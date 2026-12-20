import type { Ask } from "@workbench/agent-runtime/fake"
import { foldEvents, type ConversationItem } from "@workbench/host-api"
import type { HostClient } from "@workbench/host-client"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for answering a Question, at the `@host` Seam. The Fake Runtime's
 * Agent asks, then waits to be let go on, so a Question's Session stays in
 * its Run once it is answered; what it was told is the Fake Runtime's
 * `answers`.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

/** The Clients a Scenario numbers: "the first Client", "the second". */
let numbered: HostClient[] = []
/** The Question the Scenario's Agent asked, once it has. */
let asked: string | undefined

/** The Agent's next Run asks `ask`, then works until I let it go on. */
const willAsk = (ask: Ask) =>
  world().runtime.willReply([{ ask }, "Done."], { pause: "between" })

const choosing = (title: string, choices: string[]): Ask => ({
  title,
  kind: "choose",
  choices,
})

const conversation = async () =>
  foldEvents((await world().eventLog()).map((logged) => logged.event))

/** The Question the Session's Agent waits on. */
async function question() {
  await poll(async () => (await world().listed())?.status).toBe("blocked")
  return (await conversation()).question!
}

/** What the Session's Agent was told about its Questions, in order. */
const answers = () => {
  const w = world()
  return w.runtime.answers.filter((a) => a.sessionId === w.sessionId)
}

/** A Session in `path`, whose Agent was prompted and asks `ask`. */
async function asking(path: string, ask: Ask) {
  const w = world()
  w.project(path)
  numbered = []
  asked = undefined
  const mine = await w.mine()
  w.sessionId = await mine.open(path)
  willAsk(ask)
  await mine.prompt(w.session(), "Clean the build output")
  asked = (await question()).id
}

/** `client` answers the Question asked, whether or not it is still open. */
async function answer(client: HostClient, text: string) {
  const w = world()
  try {
    await client.answerQuestion(w.session(), asked!, text)
  } catch (error) {
    w.refused = (error as Error).message
  }
}

export const questionSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "the Agent will ask {string} with the choices {string} and {string}",
    (title: string, a: string, b: string) => willAsk(choosing(title, [a, b]))
  )

  step(
    "a Session in {string} whose Agent asks {string} with the choices {string} and {string}",
    (path: string, title: string, a: string, b: string) =>
      asking(path, choosing(title, [a, b]))
  )

  step(
    "a Session in {string} whose Agent asks {string}",
    (path: string, title: string) => asking(path, { title, kind: "text" })
  )

  step(
    "a Session in {string} whose Agent asks {string} with a time limit of {int} second",
    (path: string, title: string, seconds: number) =>
      asking(path, { title, kind: "yes_no", timeLimit: seconds * 1000 })
  )

  step("two Clients attached to it", async () => {
    const w = world()
    numbered = [await w.connect(), await w.connect()]
    for (const client of numbered) await client.attach(w.session())
  })

  // ---- When ----------------------------------------------------------------

  step("the first Client answers {string}", (text: string) =>
    answer(numbered[0]!, text)
  )

  step("the second Client answers {string}", (text: string) =>
    answer(numbered[1]!, text)
  )

  step("I dismiss the Question", async () => {
    const w = world()
    const { id } = await question()
    await (await w.mine()).dismissQuestion(w.session(), id)
  })

  step("{int} second passes without an answer", async (seconds: number) => {
    await new Promise((done) => setTimeout(done, seconds * 1000))
  })

  // ---- Then ----------------------------------------------------------------

  step("the Session is blocked", async () => {
    await poll(async () => (await world().listed())?.status).toBe("blocked")
  })

  step("the Agent receives no answer", async () => {
    await poll(() => answers().map((a) => a.answer)).toEqual([undefined])
  })

  step("the second Client is told the Question was already answered", () => {
    expect(world().refused).toBe("That Question was already answered.")
  })

  step(
    "the Conversation shows {string} went unanswered",
    async (title: string) => {
      const closed: ConversationItem = {
        kind: "question",
        title,
        unanswered: "timed_out",
      }
      await poll(async () => (await conversation()).items).toContainEqual(
        closed
      )
    }
  )
}
