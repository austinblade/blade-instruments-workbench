import type { PromptAttachment } from "@workbench/agent-runtime"

/** A Prompt as pi takes it: one message, and the images it carries. */
export type PiPrompt = {
  message: string
  images?: { type: "image"; data: string; mimeType: string }[]
}

/**
 * What pi is sent for `text` and its Attachments: each image as an image,
 * and each text file's text after what the person wrote, in a `<file>`
 * block named for it.
 */
export function piPrompt(
  text: string,
  attachments: readonly PromptAttachment[] = []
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
  return {
    message: [text, ...files].filter(Boolean).join("\n\n"),
    ...(images.length ? { images } : {}),
  }
}
