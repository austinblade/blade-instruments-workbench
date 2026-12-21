import { skillNamed, type PromptAttachment } from "@workbench/agent-runtime"

/** A Prompt as pi takes it: one message, and the images it carries. */
export type PiPrompt = {
  message: string
  images?: { type: "image"; data: string; mimeType: string }[]
}

/** pi's own syntax for following a Skill: `/skill:name rest`. */
const SKILL = "/skill:"

/**
 * What pi is sent for `text` and its Attachments: each image as an image,
 * and each text file's text after what the person wrote, in a `<file>`
 * block named for it. Text that names one of `skills` (`skillNamed`) asks
 * pi to follow it, as `/skill:name` and the rest; any other text goes as
 * written.
 */
export function piPrompt(
  text: string,
  attachments: readonly PromptAttachment[] = [],
  skills: readonly { readonly name: string }[] = []
): PiPrompt {
  const files = attachments
    .filter((a) => a.kind === "text")
    .map(
      (a) =>
        `<file name="${a.name}">\n${Buffer.from(a.data, "base64").toString("utf8")}\n</file>`
    )
  const images = attachments
    .filter((a) => a.kind === "image")
    .map((a) => ({
      type: "image" as const,
      data: a.data,
      mimeType: a.mimeType,
    }))
  const named = skillNamed(text, skills)
  const body = [named ? named.rest : text, ...files]
    .filter(Boolean)
    .join("\n\n")
  return {
    // pi takes a Skill's name up to the first space, so one follows it.
    message: named ? [`${SKILL}${named.skill}`, body].join(" ").trim() : body,
    ...(images.length ? { images } : {}),
  }
}

/**
 * Whether pi's `message` is how it gives back `sent`, as it reads a steer
 * or returns it from its queue: as sent, or with the Skill it names
 * expanded to the Skill's own text, in a `<skill name>` block, and then
 * the rest of what was sent.
 */
export function echoes(sent: string) {
  if (!sent.startsWith(SKILL)) return (message: string) => message === sent
  const space = sent.indexOf(" ")
  const name = sent.slice(SKILL.length, space === -1 ? undefined : space)
  const rest = space === -1 ? "" : sent.slice(space + 1).trim()
  const end = rest ? `</skill>\n\n${rest}` : "</skill>"
  return (message: string) =>
    message === sent ||
    (message.startsWith(`<skill name="${name}" `) && message.endsWith(end))
}
