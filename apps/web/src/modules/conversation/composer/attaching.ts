import {
  TEXT_ATTACHMENT_LIMIT,
  type Attachment,
  type NewAttachment,
} from "@workbench/host-api"

/** An Attachment in the Composer, before it is sent: its content and size. */
export type Draft = NewAttachment & { size: number }

/** The Model a Prompt goes to, as far as attaching to it goes. */
export type Taking = { name: string; images: boolean }

const TEXT_TYPE =
  /^(text\/|application\/(json|ld\+json|xml|javascript|typescript|x-sh|x-yaml|yaml|toml|sql|graphql))/
const TEXT_NAME =
  /(\.(md|markdown|mdx|txt|csv|tsv|json|jsonl|ya?ml|toml|ini|cfg|conf|env|xml|html?|css|scss|less|[cm]?[jt]sx?|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sh|bash|zsh|fish|sql|graphql|gql|proto|vue|svelte|astro|lua|r|pl|ex|exs|erl|hs|ml|clj|scala|dart|tf|gradle|lock|log|diff|patch|feature)|(^|\/)(makefile|dockerfile|readme|license|\.gitignore|\.env[\w.-]*))$/i

const kb = (bytes: number) => Math.max(1, Math.round(bytes / 1024))

/** How an Attachment's chip describes it: its kind and size. */
export const describe = ({ kind, size }: { kind: string; size: number }) =>
  `${kind === "image" ? "Image" : "Text"} · ${kb(size)} KB`

/** `bytes` as base64, a chunk at a time so a large file fits the stack. */
function base64(bytes: Uint8Array) {
  let binary = ""
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary)
}

const neither = (name: string) =>
  `${name} isn't a text file or an image, so it wasn't attached. Mention it with @ and the Agent can read it.`

/** One file as a Draft, or why it can't be attached to a Prompt to `model`. */
async function draftOf(file: File, model?: Taking): Promise<Draft | string> {
  const { name, size, type } = file
  if (type.startsWith("image/")) {
    if (model && !model.images)
      return `${model.name} doesn't take images. Choose another model, or describe it.`
    const data = base64(new Uint8Array(await file.arrayBuffer()))
    return { name, kind: "image", mimeType: type, data, size }
  }
  if (!TEXT_TYPE.test(type) && !TEXT_NAME.test(name)) return neither(name)
  if (size > TEXT_ATTACHMENT_LIMIT)
    return `${name} is ${kb(size)} KB. Attach text files under 256 KB, or mention it with @.`
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.includes(0)) return neither(name)
  const mimeType = type || "text/plain"
  return { name, kind: "text", mimeType, data: base64(bytes), size }
}

/**
 * What of `files` can be attached to a Prompt to `model`: images if the
 * model sees them, and text files up to 256 KB. Why the last one refused
 * wasn't attached, if one was refused.
 */
export async function attach(files: File[], model?: Taking) {
  const attached: Draft[] = []
  let refused: string | undefined
  for (const file of files) {
    const draft = await draftOf(file, model)
    if (typeof draft === "string") refused = draft
    else attached.push(draft)
  }
  return { attached, refused }
}

/** A kept Attachment back in the Composer, with its content. */
export const draftFrom = (
  { name, kind, mimeType, size }: Attachment,
  data: string
): Draft => ({ name, kind, mimeType, size, data })

/** What the Host is sent of a Draft: all but its size, which it counts. */
export const sent = ({ size: _, ...attachment }: Draft): NewAttachment =>
  attachment
