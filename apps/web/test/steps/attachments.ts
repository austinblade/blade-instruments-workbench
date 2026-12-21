import { expect } from "vitest"

import type { Steps } from "../features"
import { named } from "../fake-attachments"
import { world } from "../world"

/*
 * Steps for what a Prompt carries, at the `@web` Seam: the Composer's
 * attachments and `@` mentions as a person uses them, and the Prompt in
 * the Transcript after. Files are made in the browser, as a person's
 * clipboard or Finder would hand them over.
 */

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })

const KB = 1024

/** A file a Scenario names: an image, a text file, or something else. */
function file(name: string, bytes?: number) {
  if (/\.(png|jpe?g|gif|webp)$/i.test(name))
    return new File([new Uint8Array([137, 80, 78, 71])], name, {
      type: "image/png",
    })
  if (/\.(csv|txt|md|ts)$/i.test(name))
    return new File(["date,amount\n".padEnd(bytes ?? 12, "1")], name, {
      type: name.endsWith(".csv") ? "text/csv" : "text/plain",
    })
  return new File([new Uint8Array([83, 81, 76, 0, 1, 2])], name)
}

const composer = () => world().workbench.composer

/** A Session in tally, open as the Document. */
async function openSession() {
  const w = world()
  w.sessionId ??= w.host.openSession("~/dev/tally")
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await poll(() => w.workbench.sessionOpen).toBe(true)
}

/** Paste each of `names` into the Composer, and wait till they're attached. */
async function attach(...names: string[]) {
  composer().paste(names.map((name) => file(name)))
  await poll(() => composer().attached.map((a) => a.name)).toEqual(names)
}

export const attachmentSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step(["a Session", "a Session on a model that takes images"], openSession)

  step(
    "a Session on {string}, which doesn't take images",
    async (model: string) => {
      const { host } = world()
      host.accounts.signOutAll()
      host.accounts.signedInTo("OpenRouter")
      host.models.offers("openrouter", [{ name: model, images: false }])
      await openSession()
    }
  )

  step(
    [
      "a Composer with {string} attached",
      "a Composer with {string} and {string} attached",
    ],
    async (...names: string[]) => {
      await openSession()
      await attach(...names)
    }
  )

  step("a Session whose Agent is working", async () => {
    const w = world()
    w.sessionId = w.host.openSession("~/dev/tally")
    w.host.startWorking(w.sessionId)
    await openSession()
    await poll(() => w.workbench.status).toBe("working")
  })

  step(
    "I queued {string} with the image {string}",
    async (text: string, name: string) => {
      const { workbench } = world()
      await workbench.write(text)
      await attach(name)
      await workbench.pressComposer("Queue")
      await poll(() => workbench.waiting).toContainEqual({
        waiting: "queue",
        text,
      })
    }
  )

  step(
    [
      "a Session I prompted {string}",
      "a Session I prompted {string} with {string} and {string}",
    ],
    async (text: string, ...names: string[]) => {
      const w = world()
      w.sessionId = w.host.namedSession("~/dev/tally", text, names.map(named))
      await openSession()
    }
  )

  step(
    [
      "a Session in {string}, which holds {string}",
      "a Session in {string}, which holds {string} and {string}",
    ],
    async (path: string, ...files: string[]) => {
      const w = world()
      w.host.holds(path, files)
      w.sessionId = w.host.openSession(path)
      await openSession()
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I type {string} in the Composer", (text: string) =>
    composer().type(text)
  )

  step("I press ArrowDown, then Enter", async () => {
    await poll(() => composer().filesOffered?.length).toBeGreaterThan(1)
    await world().workbench.press("{ArrowDown}{Enter}")
  })

  step("I press Escape", async () => {
    if (document.activeElement?.matches("textarea[aria-label=Prompt]"))
      await poll(() => composer().filesOffered).toBeDefined()
    await world().workbench.press("{Escape}")
  })

  step(
    [
      "I choose {string} from the Composer's +",
      "I choose {string} from the Composer's + menu",
    ],
    (item: string) => composer().add(item)
  )

  step("I paste the image {string} into the Composer", (name: string) => {
    composer().paste([file(name)])
  })

  step("I drop the text file {string} on the Composer", (name: string) => {
    composer().drop([file(name)])
  })

  step(
    "I drop the text file {string}, of {int} KB, on the Composer",
    (name: string, size: number) => {
      composer().drop([file(name, size * KB)])
    }
  )

  step("I drop the file {string} on the Composer", (name: string) => {
    composer().drop([file(name)])
  })

  step("I choose Remove on {string}", (name: string) => composer().remove(name))

  step("I press Backspace in the empty Composer", async () => {
    await world().workbench.write("")
    await world().workbench.press("{Backspace}")
  })

  step("I send the Prompt", async () => {
    await world().workbench.pressComposer("Send")
  })

  step("I stop the Run", async () => {
    await world().workbench.pressComposer("Stop")
  })

  // ---- Then ----------------------------------------------------------------

  for (const [as, kind] of [
    ["an image", "image"],
    ["text", "text"],
  ])
    step(
      `the Composer has {string} attached, as ${as}`,
      async (name: string) => {
        await poll(() => composer().attached).toContainEqual({ name, kind })
      }
    )

  step("the Composer has only {string} attached", async (name: string) => {
    await poll(() => composer().attached.map((a) => a.name)).toEqual([name])
  })

  step("nothing is attached", async () => {
    await poll(() => composer().says).toBeTruthy()
    expect(composer().attached).toEqual([])
  })

  step("the Composer says {string}", async (text: string) => {
    await poll(() => composer().says).toBe(text)
  })

  step(
    "the Session is prompted with the image {string} and no text",
    async (name: string) => {
      const { host, sessionId } = world()
      await poll(() =>
        host.prompted(sessionId!).map(({ text, attachments }) => ({
          text,
          attached: attachments.map((a) => [a.name, a.kind]),
        }))
      ).toEqual([{ text: "", attached: [[name, "image"]] }])
    }
  )

  step("the Composer reads {string}", async (text: string) => {
    await poll(() => world().workbench.composerText).toBe(text)
  })

  step(
    "the Prompt {string} shows {string}, as an image, and {string}, as text",
    async (text: string, image: string, textFile: string) => {
      await poll(() => world().workbench.transcript.carried(text)).toEqual([
        { name: image, kind: "image", shown: true },
        { name: textFile, kind: "text", shown: true },
      ])
    }
  )

  step(
    [
      "the Files list offers {string}",
      "the Files list offers {string} and {string}",
    ],
    async (...files: string[]) => {
      await poll(() => composer().filesOffered).toEqual(files)
    }
  )

  step("the Files list is closed", async () => {
    // The Host is asked once typing rests: give it the time to answer.
    await new Promise((later) => setTimeout(later, 300))
    expect(composer().filesOffered).toBeUndefined()
  })

  step("the Prompt shows {string} as a mention", async (mention: string) => {
    await poll(() => world().workbench.transcript.mentions).toEqual([mention])
  })
}
