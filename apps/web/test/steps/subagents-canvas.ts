import type { Question } from "@workbench/host-api"
import { expect } from "vitest"
import { userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"
import { delegated, subagentId } from "./subagents"

/*
 * Steps for what the Subagents View adds to each row, at the `@web` Seam:
 * the Usage of a Session's Subagents and its totals, a writer's Worktree
 * and whether it was merged, and a Subagent's Question, answered in its
 * row. The fake Host lists each Subagent as the real one does.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const VIEW = "[data-subagents-view]"

/** The Subagents View's row for `agent`. */
const row = (agent: string) =>
  document.querySelector<HTMLElement>(
    `${VIEW} [data-subagent="${CSS.escape(agent)}"]`
  )

/** What a part of `agent`'s row reads. */
const reads = (agent: string, part: string) =>
  row(agent)?.querySelector(`[data-${part}]`)?.textContent?.trim()

/** The Question in `agent`'s row. */
const questionIn = (agent: string) =>
  row(agent)?.querySelector<HTMLElement>("[data-subagent-question]")

/** `agent` works, having written a line, and asks `question`. */
async function asking(agent: string, question: Omit<Question, "id">) {
  await delegated({ agent, sofar: "Reading RFC 4180." })
  const { host } = world()
  const id = subagentId(agent)
  await poll(() => host.summary(id)?.status).toBe("working")
  answers = []
  const answer = host.answer.bind(host)
  host.answer = (sessionId, text) => {
    answers.push([sessionId, text])
    answer(sessionId, text)
  }
  host.happen(id, {
    type: "question_asked",
    question: { id: `question-${agent}`, ...question },
  })
}

/** Each answer the Host was given, as [Session, answer], since asked. */
let answers: [string, string | undefined][] = []

export const subagentCanvasSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(
    "a Session whose Subagents {string} and {string} have used {int} and {int} tokens, costing ${number} and ${number}",
    async (
      a: string,
      b: string,
      tokensA: number,
      tokensB: number,
      costA: number,
      costB: number
    ) => {
      await delegated({ agent: a }, { agent: b })
      const { host } = world()
      host.reportUsage(subagentId(a), { tokens: tokensA, cost: costA })
      host.reportUsage(subagentId(b), { tokens: tokensB, cost: costB })
    }
  )

  step(
    "a Session whose Agent delegated to {string}, on the branch {string}",
    (agent: string, branch: string) => delegated({ agent, branch })
  )

  step(
    "a Session whose Subagent {string} asks {string}",
    (agent: string, title: string) => asking(agent, { title, kind: "yes_no" })
  )

  step(
    "a Session whose Subagent {string} asks for a written answer",
    (agent: string) =>
      asking(agent, {
        title: "Which files should I check besides the fixtures?",
        kind: "text",
      })
  )

  // ---- When ----------------------------------------------------------------

  step(
    "I answer {string} in {word}'s row",
    async (answer: string, agent: string) => {
      await poll(() => questionIn(agent)).toBeTruthy()
      const button = [...questionIn(agent)!.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === answer
      )
      await userEvent.click(button!)
    }
  )

  step(
    "I write {string} in {word}'s row, and answer",
    async (text: string, agent: string) => {
      await poll(() => questionIn(agent)).toBeTruthy()
      const field = questionIn(agent)!.querySelector<HTMLInputElement>(
        "[aria-label=Answer]"
      )!
      await userEvent.type(field, text)
      const answer = [...questionIn(agent)!.querySelectorAll("button")].find(
        (b) => b.textContent?.trim().startsWith("Answer")
      )
      await userEvent.click(answer!)
    }
  )

  step(
    "I write {string} in {word}'s row",
    async (text: string, agent: string) => {
      await poll(() => questionIn(agent)).toBeTruthy()
      await userEvent.type(
        questionIn(agent)!.querySelector<HTMLInputElement>(
          "[aria-label=Answer]"
        )!,
        text
      )
    }
  )

  step("another Client answers {word}'s Question", (agent: string) => {
    world().host.answer(subagentId(agent), "all of them")
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the totals read {string}, {string} and {string}",
    async (count: string, tokens: string, cost: string) => {
      const total = (part: string) =>
        document
          .querySelector(`${VIEW} [data-total=${part}]`)
          ?.textContent?.trim()
      await poll(() => [
        total("count"),
        total("tokens"),
        total("cost"),
      ]).toEqual([count, tokens, cost])
    }
  )

  step("{word}'s row reads {string}", async (agent: string, text: string) => {
    await poll(() => reads(agent, "usage")).toBe(text)
  })

  step(
    "{word}'s row shows the branch {string}",
    async (agent: string, branch: string) => {
      await poll(() => reads(agent, "worktree")).toBe(branch)
      expect(reads(agent, "merge")).toBeUndefined()
    }
  )

  step(
    "it reads {string} once {word} settles",
    async (text: string, agent: string) => {
      world().host.letReply()
      await poll(() => reads(agent, "merge")).toBe(text)
    }
  )

  step("it reads {string} once the Agent merges it", async (text: string) => {
    world().host.happen(subagentId("worker"), {
      type: "merged",
      changes: true,
    })
    await poll(() => reads("worker", "merge")).toBe(text)
  })

  step("{word}'s Agent gets {string}", async (agent: string, text: string) => {
    await poll(() => answers).toContainEqual([subagentId(agent), text])
    await poll(() => questionIn(agent)).toBeFalsy()
  })

  step(
    "{word}'s row says {string} wasn't sent",
    async (agent: string, text: string) => {
      await poll(
        () => row(agent)?.querySelector("[data-question-closed]")?.textContent
      ).toContain(`“${text}” wasn’t sent`)
    }
  )

  step("the Session that delegated is still open", () => {
    expect(world().workbench.pathname).toBe(`/sessions/${world().sessionId}`)
  })
}
