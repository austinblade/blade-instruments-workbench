import { expect, test } from "vitest"

import {
  ClientMessage,
  Conversation,
  HostMessage,
  ModelProvider,
  SignInStep,
  emptyConversation,
  foldEvents,
  isProgress,
  type Event,
} from "./index.ts"

const reply: Event[] = [
  { type: "prompted", text: "Add a --json flag" },
  { type: "run_started" },
  { type: "message_text", messageId: "m1", text: "I'll add " },
  { type: "message_text", messageId: "m1", text: "the flag." },
  {
    type: "tool_call_started",
    toolCallId: "t1",
    name: "edit",
    target: "src/export.ts",
  },
  { type: "tool_call_ended", toolCallId: "t1", output: "+1 -0", failed: false },
  { type: "message_text", messageId: "m2", text: "Done." },
  { type: "run_settled" },
]

test("a Session is working from the start of a Run until it settles", () => {
  expect(foldEvents(reply.slice(0, 2)).status).toBe("working")
  expect(foldEvents(reply).status).toBe("idle")
})

test("a Message's text grows as the Agent writes it", () => {
  expect(foldEvents(reply.slice(0, 4)).items.at(-1)).toEqual({
    kind: "message",
    id: "m1",
    text: "I'll add the flag.",
  })
})

test("the conversation is the Prompt, then Messages and Tool Calls in order", () => {
  expect(foldEvents(reply).items.map((item) => item.kind)).toEqual([
    "prompt",
    "message",
    "tool_call",
    "message",
  ])
  expect(foldEvents(reply).items[2]).toMatchObject({
    state: "done",
    output: "+1 -0",
  })
})

test("a Tool Call's output so far is its output until it ends, which says the last of it", () => {
  const command: Event[] = [
    ...reply.slice(0, 2),
    {
      type: "tool_call_started",
      toolCallId: "t1",
      name: "bash",
      kind: "command",
      target: "pnpm test",
      at: 1000,
    },
    { type: "tool_call_output", toolCallId: "t1", output: "✓ export" },
    { type: "tool_call_output", toolCallId: "t1", output: "✓ export\n✓ cli" },
  ]
  expect(foldEvents(command).items.at(-1)).toMatchObject({
    tool: "command",
    state: "running",
    output: "✓ export\n✓ cli",
    startedAt: 1000,
  })
  const ended = foldEvents([
    ...command,
    {
      type: "tool_call_ended",
      toolCallId: "t1",
      output: "1 failed",
      failed: true,
      exitCode: 1,
      took: 3000,
      at: 4000,
    },
    { type: "tool_call_output", toolCallId: "t1", output: "late" },
  ])
  expect(ended.items.at(-1)).toMatchObject({
    state: "failed",
    output: "1 failed",
    exitCode: 1,
    took: 3000,
    endedAt: 4000,
  })
})

test("a Tool Call from before tools had kinds is another kind of tool", () => {
  expect(foldEvents(reply).items[2]).toMatchObject({ tool: "other" })
})

const working: Event[] = [
  { type: "prompted", text: "Add a --json flag" },
  { type: "run_started" },
  {
    type: "tool_call_started",
    toolCallId: "t1",
    name: "edit",
    target: "src/serialise.ts",
  },
]
const waits = (promptId: string, text: string, waiting: "steer" | "queue") =>
  ({ type: "prompt_waiting", promptId, text, waiting }) as const

test("Waiting Prompts are listed in the order they were sent", () => {
  const conversation = foldEvents([
    ...working,
    waits("p1", "Use the row builder", "steer"),
    waits("p2", "Also update the README", "queue"),
  ])
  expect(conversation.waiting).toEqual([
    { id: "p1", text: "Use the row builder", waiting: "steer" },
    { id: "p2", text: "Also update the README", waiting: "queue" },
  ])
})

test("a steer the Agent reads leaves the waiting list and joins the conversation as steered", () => {
  const conversation = foldEvents([
    ...working,
    waits("p1", "Use the row builder", "steer"),
    { type: "steered", text: "Use the row builder" },
  ])
  expect(conversation.waiting).toEqual([])
  expect(conversation.items.at(-1)).toEqual({
    kind: "prompt",
    text: "Use the row builder",
    steered: true,
  })
})

test("a steered Prompt keeps what it carried, as it waited", () => {
  const header = {
    id: "a1",
    name: "header.png",
    kind: "image" as const,
    mimeType: "image/png",
    size: 3,
  }
  const conversation = foldEvents([
    ...working,
    {
      type: "prompt_waiting",
      promptId: "p1",
      text: "Like this",
      attachments: [header],
      waiting: "steer",
    },
    { type: "steered", text: "Like this" },
  ])
  expect(conversation.items.at(-1)).toEqual({
    kind: "prompt",
    text: "Like this",
    attachments: [header],
    steered: true,
  })
})

test("a queued Prompt leaves the waiting list when its Run starts, and a removed one when it is removed", () => {
  const conversation = foldEvents([
    ...working,
    waits("p1", "First", "queue"),
    waits("p2", "Second", "queue"),
    { type: "prompt_removed", promptId: "p2" },
    { type: "run_settled" },
    { type: "prompted", text: "First", promptId: "p1" },
  ])
  expect(conversation.waiting).toEqual([])
  expect(conversation.items.at(-1)).toEqual({ kind: "prompt", text: "First" })
})

test("a stopped Run ends the conversation with a Stopped mark, and what was running is stopped", () => {
  const conversation = foldEvents([
    ...working,
    { type: "run_settled", stopped: true },
  ])
  expect(conversation.status).toBe("idle")
  expect(conversation.items.at(-2)).toMatchObject({ state: "stopped" })
  expect(conversation.items.at(-1)).toEqual({ kind: "stopped" })
})

test("a Run the Host stopped in ends Interrupted, and its waiting steers are queued", () => {
  const conversation = foldEvents([
    ...working,
    { type: "prompt_waiting", promptId: "p1", text: "Steer", waiting: "steer" },
    { type: "prompt_waiting", promptId: "p2", text: "Queue", waiting: "queue" },
    { type: "run_settled", interrupted: true },
  ])
  expect(conversation.status).toBe("idle")
  expect(conversation.items.at(-2)).toMatchObject({ state: "stopped" })
  expect(conversation.items.at(-1)).toEqual({ kind: "interrupted" })
  expect(conversation.waiting).toEqual([
    { id: "p1", text: "Steer", waiting: "queue" },
    { id: "p2", text: "Queue", waiting: "queue" },
  ])
})

const scout = { sessionId: "s2", agent: "scout", brief: "Map the importer" }

test("a Delegation stands in for the Tool Call that made it", () => {
  const conversation = foldEvents([
    { type: "prompted", text: "Delegate it" },
    { type: "run_started" },
    {
      type: "tool_call_started",
      toolCallId: "t1",
      name: "delegate",
      target: "",
    },
    { type: "delegated", delegationId: "1", subagents: [scout] },
    {
      type: "tool_call_ended",
      toolCallId: "t1",
      output: "Started",
      failed: false,
    },
  ])
  expect(conversation.items.at(-1)).toEqual({
    kind: "delegation",
    delegationId: "1",
    subagents: [scout],
  })
  expect(conversation.items.some((i) => i.kind === "tool_call")).toBe(false)
})

test("the Reports' Prompt is the Reports, even after it waited", () => {
  const report = { ...scout, text: "It is in src/import.ts." }
  const conversation = foldEvents([
    ...working,
    { type: "reported", delegationId: "1", reports: [report] },
    {
      type: "prompt_waiting",
      promptId: "p1",
      text: "Your Subagents have reported.",
      waiting: "queue",
      reports: "1",
    },
    { type: "run_settled" },
    {
      type: "prompted",
      text: "Your Subagents have reported.",
      promptId: "p1",
      reports: "1",
    },
  ])
  expect(conversation.waiting).toEqual([])
  expect(conversation.items.at(-1)).toEqual({
    kind: "reports",
    delegationId: "1",
    text: "Your Subagents have reported.",
    reports: [report],
  })
})

test("folding never changes the conversation it starts from", () => {
  const before = JSON.parse(JSON.stringify(emptyConversation))
  foldEvents(reply)
  expect(emptyConversation).toEqual(before)
})

test("a command that isn't in the Host API is refused at the seam", () => {
  expect(
    ClientMessage.safeParse({ id: 1, command: { type: "rm_rf" } }).success
  ).toBe(false)
  expect(HostMessage.safeParse({ type: "hello", epoch: "" }).success).toBe(
    false
  )
})

test("a Model Provider with a field nobody declared is refused, so no Credential rides along", () => {
  const anthropic = {
    id: "anthropic",
    name: "Anthropic",
    methods: ["api_key"],
    popular: true,
    account: { method: "api_key" },
  }
  expect(ModelProvider.safeParse(anthropic).success).toBe(true)
  expect(
    ModelProvider.safeParse({ ...anthropic, key: "sk-ant-test" }).success
  ).toBe(false)
  expect(
    ModelProvider.safeParse({
      ...anthropic,
      account: { method: "api_key", key: "sk-ant-test" },
    }).success
  ).toBe(false)
})

test("a Sign-in sends the person only to an http(s) page", () => {
  const step = (url: string) =>
    SignInStep.safeParse({ kind: "open_page", url, pasteCode: false }).success
  expect(step("https://sign-in.example.com/anthropic")).toBe(true)
  expect(step("javascript:alert(1)")).toBe(false)
})

const thinks = (text: string, at: number): Event => ({
  type: "thinking_text",
  thinkingId: "k1",
  text,
  at,
})

test("the Agent's thinking grows as it thinks, open until it ends", () => {
  const conversation = foldEvents([
    ...reply.slice(0, 2),
    thinks("The rows are ", 1_000),
    thinks("built in export.ts", 2_000),
  ])
  expect(conversation.items.at(-1)).toEqual({
    kind: "thinking",
    id: "k1",
    text: "The rows are built in export.ts",
    startedAt: 1_000,
  })
})

test("thinking that ends says when, and comes before what the Agent wrote", () => {
  const conversation = foldEvents([
    ...reply.slice(0, 2),
    thinks("The rows are built in export.ts", 1_000),
    { type: "thinking_ended", thinkingId: "k1", at: 15_000 },
    { type: "message_text", messageId: "m1", text: "Done." },
  ])
  expect(conversation.items.slice(1)).toEqual([
    {
      kind: "thinking",
      id: "k1",
      text: "The rows are built in export.ts",
      startedAt: 1_000,
      endedAt: 15_000,
    },
    { kind: "message", id: "m1", text: "Done." },
  ])
})

test("thinking a Run settles on has ended, when unknown", () => {
  const conversation = foldEvents([
    ...reply.slice(0, 2),
    thinks("The rows", 1_000),
    { type: "run_settled", stopped: true },
  ])
  expect(conversation.items[1]).toMatchObject({ kind: "thinking", ended: true })
})

test("a Suggested Prompt stands until a Prompt starts the next Run", () => {
  const settled: Event[] = [
    { type: "prompted", text: "Add a --json flag" },
    { type: "run_started" },
    { type: "run_settled" },
    { type: "prompt_suggested", text: "commit this" },
  ]
  expect(isProgress(settled[3]!)).toBe(true)
  expect(foldEvents(settled).suggested).toBe("commit this")
  const next = foldEvents([
    ...settled,
    { type: "prompted", text: "run the tests" },
  ])
  expect(next.suggested).toBeUndefined()
  expect(next.items.at(-1)).toMatchObject({ text: "run the tests" })
  expect(Conversation.parse(foldEvents(settled)).suggested).toBe("commit this")
})
