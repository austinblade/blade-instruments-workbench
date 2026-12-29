import { expect, test } from "vitest"

import { agentRuntimeContract } from "./contract.ts"
import { FakeRuntime } from "./fake.ts"
import type { AgentEvent, SignInStep } from "./port.ts"
import { skillNamed } from "./skills.ts"

agentRuntimeContract("the Fake Runtime", async () => {
  let runtime = new FakeRuntime()
  return {
    get runtime() {
      return runtime
    },
    directory: "/home/person/dev/tally",
    willReply: (text) => runtime.willReply([text]),
    willThink: (thought, text) => runtime.willReply([{ think: thought }, text]),
    willKeepWorking: () => runtime.willReply(["Done."], { pause: "before" }),
    finishTurn: (text) => runtime.letReply([text]),
    willGuess: (text) => {
      if (text !== null) runtime.willGuess(text)
    },
    willTitle: (title) => {
      if (title !== null) runtime.titles.will(title)
    },
    willAsk: (title, choices) =>
      runtime.willReply([
        {
          ask: { title, kind: "choose", choices },
          then: (answer) => [answer ?? "No answer"],
        },
      ]),
    provider: "anthropic",
    apiKey: "sk-ant-contract",
    async restarted() {
      runtime = new FakeRuntime()
      return runtime
    },
    offered: (id) => (runtime.offered.get(id) ?? []).map((s) => s.path),
    read: () =>
      runtime.received.map(({ sessionId, text }) => {
        const named = skillNamed(text, runtime.offered.get(sessionId) ?? [])
        return named ? { skill: named.skill, text: named.rest } : { text }
      }),
  }
})

async function run(runtime: FakeRuntime, prompt = "Add a --json flag") {
  const { id } = await runtime.open("/home/person/dev/tally")
  const events: AgentEvent[] = []
  runtime.events(id, (event) => events.push(event))
  await runtime.prompt(id, prompt)
  return events
}

const settled = (events: AgentEvent[]) =>
  events.some((event) => event.type === "run_settled")

test("an Agent told to wait for me works until I let it reply", async () => {
  const runtime = new FakeRuntime()
  runtime.willReply(["Done."], { pause: "before" })
  const events = await run(runtime)
  await expect.poll(() => runtime.waiting).toBe(true)
  expect(settled(events)).toBe(false)
  runtime.letReply()
  await expect.poll(() => settled(events)).toBe(true)
})

test("an Agent that replies in parts waits for me between them", async () => {
  const runtime = new FakeRuntime()
  runtime.willReply(["I'll add the flag.", "Done."], { pause: "between" })
  const events = await run(runtime)
  await expect.poll(() => runtime.waiting).toBe(true)
  expect(JSON.stringify(events)).toContain("flag.")
  expect(JSON.stringify(events)).not.toContain("Done.")
  runtime.letReply()
  await expect.poll(() => settled(events)).toBe(true)
})

test("with nothing scripted, the Agent gives its default reply", async () => {
  const runtime = new FakeRuntime({ reply: (prompt) => [`You said ${prompt}`] })
  const events = await run(runtime, "hello")
  await expect.poll(() => settled(events)).toBe(true)
  expect(
    events.map((e) => (e.type === "message_text" ? e.text : "")).join("")
  ).toBe("You said hello")
})

test("a Tool Call starts and ends inside the Run", async () => {
  const runtime = new FakeRuntime()
  runtime.willReply([{ tool: "read", target: "README.md", output: "# tally" }])
  const events = await run(runtime)
  await expect.poll(() => settled(events)).toBe(true)
  expect(events.map((e) => e.type)).toEqual([
    "run_started",
    "tool_call_started",
    "tool_call_ended",
    "run_settled",
  ])
})

test("a device code Sign-in shows its code, and signs in once I finish on the site", async () => {
  const runtime = new FakeRuntime()
  const steps: SignInStep[] = []
  const attempt = runtime.signIn(
    "github-copilot",
    { method: "device_code" },
    (step) => steps.push(step)
  )
  await expect.poll(() => steps[0]).toMatchObject({ code: "WDJB-MJHT" })
  runtime.finishOnProvidersSite()
  expect(await attempt.finished).toBe("signed_in")
})

test("a browser Sign-in signs in with the code I paste back", async () => {
  const runtime = new FakeRuntime()
  const attempt = runtime.signIn("anthropic", { method: "browser" }, () => {})
  attempt.answer("abc#123")
  expect(await attempt.finished).toBe("signed_in")
  const providers = await runtime.providers()
  expect(providers.find((p) => p.id === "anthropic")?.signedIn).toBe("browser")
})

test("it knows 43 Model Providers, the popular five first", async () => {
  const providers = await new FakeRuntime().providers()
  expect(providers).toHaveLength(43)
  expect(providers.filter((p) => p.popular).map((p) => p.name)).toEqual([
    "Anthropic",
    "OpenAI",
    "GitHub Copilot",
    "Google",
    "OpenRouter",
  ])
})

const tdd = { name: "tdd", path: "/state/skills/tdd/SKILL.md" }

test("it records the Skills each Session was offered, open or resumed", async () => {
  const runtime = new FakeRuntime()
  const { id } = await runtime.open("/home/person/dev/tally", { skills: [tdd] })
  await runtime.resume("elsewhere", "/home/person/dev/ledger")
  expect(runtime.offered.get(id)).toEqual([tdd])
  expect(runtime.offered.get("elsewhere")).toEqual([])
})

test("resuming a Session it has open keeps the Skills it has", async () => {
  const runtime = new FakeRuntime()
  const { id } = await runtime.open("/home/person/dev/tally", { skills: [tdd] })
  await runtime.resume(id, "/home/person/dev/tally", { skills: [] })
  expect(runtime.offered.get(id)).toEqual([tdd])
})

test("a Prompt or steer that names a Skill records it, and keeps what I wrote", async () => {
  const runtime = new FakeRuntime()
  const { id } = await runtime.open("/home/person/dev/tally", { skills: [tdd] })
  runtime.willReply(["Done."], { pause: "before" })
  await runtime.prompt(id, "/tdd add a --json flag")
  await runtime.steer(id, "/tdd and a --csv one")
  runtime.letReply()
  await expect.poll(() => runtime.received).toHaveLength(2)
  expect(runtime.received.map(({ text, skill }) => ({ text, skill }))).toEqual([
    { text: "/tdd add a --json flag", skill: "tdd" },
    { text: "/tdd and a --csv one", skill: "tdd" },
  ])
})

test("a / that names none of the Session's Skills is read as written", async () => {
  const runtime = new FakeRuntime()
  const { id } = await runtime.open("/home/person/dev/tally", { skills: [tdd] })
  const other = await runtime.open("/home/person/dev/ledger")
  await runtime.prompt(id, "/usr/bin has no git")
  await runtime.prompt(other.id, "/tdd add a flag")
  expect(runtime.received.map((r) => r.skill)).toEqual([undefined, undefined])
  expect(runtime.received[0]!.text).toBe("/usr/bin has no git")
})

const reviewer = {
  name: "reviewer",
  instructions: "Review; change nothing.",
  tools: ["read", "search"] as const,
}

test("it records the Named Agent each Session opened as", async () => {
  const runtime = new FakeRuntime()
  const named = await runtime.open("/home/person/dev/tally", {
    agent: reviewer,
  })
  const plain = await runtime.open("/home/person/dev/tally")
  expect(runtime.agents.get(named.id)).toEqual(reviewer)
  expect(runtime.agents.has(plain.id)).toBe(false)
})

test("a Named Agent's Tool Call of a kind it may not use ends as an error", async () => {
  const runtime = new FakeRuntime()
  const { id } = await runtime.open("/home/person/dev/tally", {
    agent: reviewer,
  })
  const events: AgentEvent[] = []
  runtime.events(id, (event) => events.push(event))
  const change = { path: "src/a.ts", patch: "@@ -0,0 +1 @@\n+a" }
  runtime.willReply([
    { tool: "grep", kind: "search", target: "TODO", output: "none" },
    { tool: "edit", kind: "change", target: "src/a.ts", change },
  ])
  await runtime.prompt(id, "Tidy it")
  await expect
    .poll(() => events.some((e) => e.type === "run_settled"))
    .toBe(true)
  const ended = events.filter((e) => e.type === "tool_call_ended")
  expect(ended).toEqual([
    expect.objectContaining({ output: "none", failed: false }),
    expect.objectContaining({ failed: true }),
  ])
  expect(ended[1]).not.toHaveProperty("change")
  expect(ended[1]!.output).toMatch(/not allowed/)
})

test("its Agents reach the local model it is told of, on its port", async () => {
  const runtime = new FakeRuntime({
    localModel: { baseUrl: "http://127.0.0.1:11434/v1" },
  })
  const { id } = await runtime.open("/home/person/dev/tally")
  expect(runtime.reaches(id)).toEqual([
    { host: "localhost", port: 11434, for: "Local model" },
  ])
})
