import assert from "node:assert/strict"

import type { AgentEvent, AgentRuntime } from "@workbench/agent-runtime"

import type { FakeModel } from "./fake-model.ts"
import { until } from "./waiting.ts"

/** A PNG of one pixel, as a Prompt carries an image. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

/**
 * A Prompt's Attachments reach the model: the image as an image, the text
 * file's text with the Prompt's; a steer carrying a file is read as what
 * the person wrote. Two model requests, on one new Session.
 */
export async function attaching(
  runtime: AgentRuntime,
  model: FakeModel,
  directory: string,
  untilSettled: (id: string) => {
    events: AgentEvent[]
    settled: Promise<AgentEvent[]>
  }
) {
  const attach = await runtime.open(directory)
  model.next({ stall: true })
  model.next({ text: "Seen." })
  const attached = untilSettled(attach.id)
  await runtime.prompt(attach.id, "Match this order", [
    { name: "header.png", kind: "image", mimeType: "image/png", data: PNG },
    {
      name: "expected.csv",
      kind: "text",
      mimeType: "text/csv",
      data: Buffer.from("date,amount").toString("base64"),
    },
  ])
  await until(() =>
    attached.events.some((event) => event.type === "message_text")
  )
  await runtime.steer(attach.id, "And the footer", [
    {
      name: "footer.txt",
      kind: "text",
      mimeType: "text/plain",
      data: Buffer.from("total").toString("base64"),
    },
  ])
  model.release()
  const attachEvents = await attached.settled
  assert.deepEqual(
    attachEvents.filter((event) => event.type === "steered"),
    [{ type: "steered", text: "And the footer" }]
  )
  const sent = JSON.stringify(model.requests.at(-1)!.messages)
  for (const part of [
    "Match this order",
    '<file name=\\"expected.csv\\">\\ndate,amount',
    `data:image/png;base64,${PNG}`,
    '<file name=\\"footer.txt\\">\\ntotal',
  ])
    assert.ok(sent.includes(part), `${part} in ${sent}`)
}
