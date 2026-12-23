import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { AgentEvent, AgentRuntime } from "@workbench/agent-runtime"

import { agents } from "./agents.ts"
import type { FakeModel } from "./fake-model.ts"
import { until } from "./waiting.ts"

/** A line only the skill's SKILL.md has, so the model saw pi read it. */
const BODY = "Write the failing test before the code, every time."
const MINE = "Answer only in haiku, as the person's own skill says."

/** A skill folder in `parent`: its SKILL.md, with `body` under it. */
function skill(parent: string, name: string, body: string) {
  mkdirSync(join(parent, name), { recursive: true })
  const path = join(parent, name, "SKILL.md")
  writeFileSync(
    path,
    `---\nname: ${name}\ndescription: The ${name} way of working.\n---\n\n${body}\n`
  )
  return path
}

/**
 * A Session's Skills reach pi, and only they do: `/tdd …` makes the model
 * read the skill's own text, in a Prompt and in a steer read as what the
 * person wrote; a skill in the person's ~/.agents/skills reaches the model
 * nowhere; and a / that names no skill reaches it as written. Three model
 * requests, on one new Session.
 */
export async function skills(
  runtime: AgentRuntime,
  model: FakeModel,
  { directory, home, root }: { directory: string; home: string; root: string },
  untilSettled: (id: string) => {
    events: AgentEvent[]
    settled: Promise<AgentEvent[]>
  }
) {
  skill(join(home, ".agents", "skills"), "mine", MINE)
  const path = skill(join(root, "skills"), "tdd", BODY)
  const session = await runtime.open(directory, {
    skills: [{ name: "tdd", path }],
  })
  const sent = () => JSON.stringify(model.requests.at(-1)!.messages)

  model.next({ stall: true })
  model.next({ text: "Following tdd." })
  const followed = untilSettled(session.id)
  await runtime.prompt(session.id, "/tdd add a flag")
  await until(() =>
    followed.events.some((event) => event.type === "message_text")
  )
  await runtime.steer(session.id, "/tdd and a test for it")
  model.release()
  const events = await followed.settled
  assert.deepEqual(
    events.filter((event) => event.type === "steered"),
    [{ type: "steered", text: "/tdd and a test for it" }]
  )
  const asked = sent()
  for (const part of [BODY, "add a flag", "and a test for it"])
    assert.ok(asked.includes(part), `${part} in ${asked}`)
  assert.ok(!asked.includes("/skill:"), asked)

  model.next({ text: "Noted." })
  const plain = untilSettled(session.id)
  await runtime.prompt(session.id, "/usr/bin has no git")
  await plain.settled
  const last = model.requests.at(-1)!.messages.at(-1)
  assert.ok(
    JSON.stringify(last).includes('"/usr/bin has no git"'),
    JSON.stringify(last)
  )
  const everything = JSON.stringify(model.requests)
  assert.ok(everything.includes("<name>tdd</name>"), "tdd wasn't offered")
  for (const theirs of ["<name>mine</name>", "skills/mine", MINE])
    assert.ok(!everything.includes(theirs), `${theirs} reached the model`)
}

/** What a Session's Agent is given: its Skills, then a Named Agent's own. */
export async function given(
  ...[runtime, model, folders, untilSettled]: Parameters<typeof skills>
) {
  await skills(runtime, model, folders, untilSettled)
  await agents(runtime, model, folders.directory, untilSettled)
}
