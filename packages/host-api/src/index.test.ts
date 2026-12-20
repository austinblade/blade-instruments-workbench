import { expect, test } from "vitest"

import {
  ClientMessage,
  HostMessage,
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
