import {
  foldEvents,
  type AttachmentKind,
  type NewAttachment,
} from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for what a Prompt carries, at the `@host` Seam. An image's content
 * is made from its name, so what the Agent receives can be checked byte
 * for byte against what was sent.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

const base64 = (text: string) => Buffer.from(text).toString("base64")

/** The image `name`, as a Client attaches it. */
const image = (name: string): NewAttachment => ({
  name,
  kind: "image",
  mimeType: "image/png",
  data: base64(`png of ${name}`),
})

/** The text file `name`, holding `text`, as a Client attaches it. */
const textFile = (name: string, text: string): NewAttachment => ({
  name,
  kind: "text",
  mimeType: "text/csv",
  data: base64(text),
})

async function openSession() {
  const w = world()
  w.project("~/tally")
  const mine = await w.mine()
  w.sessionId = await mine.open("~/tally")
  await mine.attach(w.session())
}

async function prompt(
  text: string,
  carries: NewAttachment[],
  waiting?: "queue"
) {
  const w = world()
  await (await w.mine()).prompt(w.session(), text, waiting, carries)
}

/** Whether the Agent received `text`, carrying just `carried`. */
async function received(text: string, carried: NewAttachment) {
  const w = world()
  await poll(() =>
    w.runtime.received
      .filter((r) => r.sessionId === w.sessionId && r.text === text)
      .map((r) => r.attachments)
  ).toContainEqual([carried])
}

/** The Attachment of kind `kind` named `name` on the Session's Prompt `text`. */
async function carriedBy(text: string, name: string, kind: AttachmentKind) {
  const w = world()
  const { items } = foldEvents((await w.eventLog()).map((l) => l.event))
  const item = items.find((i) => i.kind === "prompt" && i.text === text)
  const attachment =
    item?.kind === "prompt"
      ? item.attachments?.find((a) => a.name === name)
      : undefined
  expect(attachment?.kind).toBe(kind)
  return attachment!
}

export const attachmentSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(["a Session", "a Session on a model that takes images"], openSession)

  step("a Session whose Agent is working", async () => {
    const w = world()
    await openSession()
    w.runtime.willReply(["Done."], { pause: "before" })
    await prompt("Add a --json flag", [])
    await poll(async () => (await w.listed())?.status).toBe("working")
  })

  step(
    "I prompted a Session {string} with the image {string}",
    async (text: string, name: string) => {
      await openSession()
      await prompt(text, [image(name)])
      await received(text, image(name))
    }
  )

  // ---- When ----------------------------------------------------------------

  step(
    "I prompt {string} with the image {string}",
    (text: string, name: string) => prompt(text, [image(name)])
  )

  step(
    "I prompt {string} with the text file {string}, holding {string}",
    (text: string, name: string, holding: string) =>
      prompt(text, [textFile(name, holding)])
  )

  step(
    "I queue {string} with the image {string}",
    async (text: string, name: string) => {
      // Its Run, when it starts, works until I let it go on too.
      world().runtime.willReply(["Done."], { pause: "before" })
      await prompt(text, [image(name)], "queue")
    }
  )

  // ---- Then ----------------------------------------------------------------

  step(
    "the Agent receives {string} with the image {string}",
    (text: string, name: string) => received(text, image(name))
  )

  step(
    "the Agent receives {string} with the file {string}, holding {string}",
    (text: string, name: string, holding: string) =>
      received(text, textFile(name, holding))
  )

  step(
    "the Session's Prompt {string} has the image {string}",
    async (text: string, name: string) => {
      const w = world()
      const { id } = await carriedBy(text, name, "image")
      const client = await w.connect()
      const data = await client.readAttachment(w.session(), id)
      await client.close()
      expect(data).toBe(image(name).data)
    }
  )
}
