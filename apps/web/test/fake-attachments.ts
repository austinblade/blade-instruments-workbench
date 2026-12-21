import type { Attachment, NewAttachment } from "@workbench/host-api"

/*
 * What the fake Host's Prompts carry (fake-host.ts): each Attachment's
 * content by its id, as a real Host keeps it in its State Dir.
 */

/** How many bytes `base64` holds. */
const bytesIn = (base64: string) =>
  Math.floor((base64.length * 3) / 4) - (base64.match(/=+$/)?.[0].length ?? 0)

/** A file as a Scenario names it: an image if it looks like one, else text. */
export const named = (name: string): NewAttachment => {
  const image = /\.(png|jpe?g|gif|webp)$/i.test(name)
  return {
    name,
    kind: image ? "image" : "text",
    mimeType: image ? "image/png" : "text/plain",
    data: btoa(`content of ${name}`),
  }
}

export class FakeAttachments {
  private readonly kept = new Map<string, string>()
  private ids = 0

  /** Keep what a Prompt carries: each is known by its id from now on. */
  keep(carries: NewAttachment[] = []): Attachment[] {
    return carries.map(({ data, ...attachment }) => {
      const id = `attachment-${++this.ids}`
      this.kept.set(id, data)
      return { id, ...attachment, size: bytesIn(data) }
    })
  }

  read(id: string) {
    const data = this.kept.get(id)
    if (data === undefined) throw new Error(`There is no Attachment ${id}`)
    return data
  }
}
