import { expect } from "vitest"

import type { Steps } from "../features"
import { world } from "../world"

/*
 * Steps for answering a Question, at the `@web` Seam: the Question card
 * above the Composer as a person reads and answers it, over a Host whose
 * Agent asks and waits.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

/** Whether the Composer is active for a running Session (Stop is offered). */
const composerRunning = () => {
  const form = document.querySelector(
    "[data-document=session] form[aria-label=Composer]"
  )
  const textarea = form?.querySelector<HTMLTextAreaElement>("textarea")
  const stop = [...(form?.querySelectorAll("button") ?? [])].some((b) =>
    b.getAttribute("aria-label")?.startsWith("Stop")
  )
  return Boolean(textarea && !textarea.disabled && stop)
}

export const questionSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session in {string} whose Agent asks {string} with the choices {string} and {string}",
    async (path: string, title: string, a: string, b: string) => {
      const w = world()
      w.sessionId = w.host.askingSession(path, title, [a, b])
      await w.workbench.start(w.client)
      // The Rail lists its Project, folded, as a Workbench just opened does.
      await poll(() => w.workbench.rail.projects.length).toBe(1)
    }
  )

  step("I have that Session open", async () => {
    const w = world()
    await w.workbench.rail.open(w.sessionId!)
    await poll(() => w.workbench.status).toBe("blocked")
    await poll(() => w.workbench.question.title).toBeDefined()
  })

  // ---- When ----------------------------------------------------------------

  step("another Client answers {string}", (answer: string) => {
    const w = world()
    w.host.answer(w.sessionId!, answer)
  })

  // An answer to the Question, a file from the Composer's Files list, or
  // a button in Settings or above the Composer.
  step("I choose {string}", async (choice: string) => {
    const { workbench } = world()
    if (await workbench.composer.chooseFile(choice)) return
    if (await workbench.settings.choose(choice)) return
    await workbench.question.choose(choice)
  })

  step(
    "the Agent asks {string} with the choices {string} and {string}",
    (title: string, a: string, b: string) => {
      const w = world()
      w.host.happen(w.sessionId!, {
        type: "question_asked",
        question: {
          id: "question-arrives",
          title,
          kind: "choose",
          choices: [a, b],
        },
      })
    }
  )

  // ---- Then ----------------------------------------------------------------

  step("I'm still writing in the Composer", () => {
    const field = document.activeElement
    expect(field?.closest("form[aria-label=Composer]")).toBeTruthy()
    expect((field as HTMLTextAreaElement).value).toBe("and keep the")
  })

  step("{string} has my keys", async (choice: string) => {
    await poll(() => document.activeElement?.textContent?.trim()).toMatch(
      new RegExp(`${choice}$`)
    )
  })

  step(
    "the Document shows the Question {string} above the Composer",
    async (title: string) => {
      const { question } = world().workbench
      await poll(() => question.title).toBe(title)
      expect(question.aboveComposer).toBe(true)
    }
  )

  step("the Composer can steer the Agent", async () => {
    await poll(composerRunning).toBe(true)
  })

  step("the Document no longer shows the Question", async () => {
    await poll(() => world().workbench.question.title).toBeUndefined()
  })

  step(
    "the Transcript shows {string} answered {string}",
    async (title: string, answer: string) => {
      const asked = () =>
        [...document.querySelectorAll("[data-item=question]")].map((item) =>
          item.textContent?.trim()
        )
      await poll(asked).toContainEqual(`Asked${title}→${answer}`)
    }
  )
}
