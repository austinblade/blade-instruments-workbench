import { expect, test } from "vitest"

import {
  ClientMessage,
  HostMessage,
  ModelProvider,
  SignInStep,
  emptyConversation,
  foldEvents,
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
