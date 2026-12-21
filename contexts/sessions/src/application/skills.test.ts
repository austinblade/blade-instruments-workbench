import { FakeRuntime } from "@workbench/agent-runtime/fake"
import { foldEvents, type Event } from "@workbench/host-api"
import { expect, test } from "vitest"

import type { SessionSkill, SessionStore, SkillCatalog } from "./ports/index.ts"
import { createSessions } from "./sessions.ts"

/*
 * The Skills a Session offers (contexts/projects, Skill): those its
 * Project offers when its Agent starts, kept until it starts again.
 */

const TALLY = "/home/person/dev/tally"

const skill = (name: string): SessionSkill => ({
  name,
  description: `${name}'s way`,
  from: "host",
  path: `/state/skills/${name}/SKILL.md`,
})

/** A catalog offering `names` now; a test changes them as it goes. */
function catalog(...names: string[]) {
  const offered = { names }
  const skills: SkillCatalog = {
    forProject: async () => offered.names.map(skill),
  }
  return { offered, skills }
}

function memoryStore(): SessionStore {
  const logs = new Map<string, Event[]>()
  return {
    load: () => [...logs].map(([id, events]) => ({ id, events: [...events] })),
    append: (id, event) => void logs.set(id, [...(logs.get(id) ?? []), event]),
    remove: (id) => void logs.delete(id),
  }
}

function host(skills: SkillCatalog, store = memoryStore()) {
  const agents = new FakeRuntime({ signedIn: ["anthropic"] })
  const clock = { now: () => 0, after: () => () => {} }
  const sessions = createSessions({ agents, clock, store, skills, epoch: "e" })
  return { agents, sessions, store }
}

const items = (sessions: ReturnType<typeof host>["sessions"], id: string) => {
  const events: Event[] = []
  const { catchUp } = sessions.attach(id, { epoch: "e", sequence: 0 }, () => {})
  if (catchUp.kind === "replay")
    events.push(...catchUp.events.map((l) => l.event))
  return foldEvents(events).items
}

test("a Prompt that names a Skill says so in the Session's Events", async () => {
  const { sessions } = host(catalog("tdd").skills)
  const { id } = await sessions.open(TALLY)

  await sessions.prompt(id, "/tdd add a flag")
  await sessions.stopRun(id)
  await sessions.prompt(id, "/usr/bin has no git")

  expect(items(sessions, id).filter((i) => i.kind === "prompt")).toEqual([
    { kind: "prompt", text: "/tdd add a flag", skill: "tdd" },
    { kind: "prompt", text: "/usr/bin has no git" },
  ])
})

test("a Session keeps the Skills it opened with", async () => {
  const { offered, skills } = catalog("tdd")
  const { agents, sessions } = host(skills)
  const { id } = await sessions.open(TALLY)

  offered.names = ["tdd", "grilling"]

  expect((await sessions.skills(id)).map((s) => s.name)).toEqual(["tdd"])
  expect(agents.offered.get(id)).toEqual([
    { name: "tdd", path: "/state/skills/tdd/SKILL.md" },
  ])
})

test("a Session asleep offers what it will when it wakes, and wakes with it", async () => {
  const { offered, skills } = catalog("tdd")
  const first = host(skills)
  const { id } = await first.sessions.open(TALLY)
  offered.names = ["grilling"]

  const next = host(skills, first.store)
  expect((await next.sessions.skills(id)).map((s) => s.name)).toEqual([
    "grilling",
  ])

  await next.sessions.prompt(id, "/grilling my plan")
  expect(next.agents.offered.get(id)?.map((s) => s.name)).toEqual(["grilling"])
  expect(items(next.sessions, id).at(-1)).toMatchObject({ skill: "grilling" })
})
