import { z } from "zod"

/*
 * What a Prompt carries besides its text (contexts/sessions/CONTEXT.md):
 * an image the Agent sees, or a text file whose text it reads.
 */

export const AttachmentKind = z.enum(["image", "text"])
export type AttachmentKind = z.infer<typeof AttachmentKind>

/** The most a text file can be to be attached: 256 KB. */
export const TEXT_ATTACHMENT_LIMIT = 256 * 1024

/** An Attachment as the Host keeps it: its content is read by its id. */
export const Attachment = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: AttachmentKind,
  mimeType: z.string().min(1),
  /** In bytes. */
  size: z.number().int().nonnegative(),
})
export type Attachment = z.infer<typeof Attachment>

/** An Attachment as a Client sends it with a Prompt: its content, base64. */
export const NewAttachment = z.object({
  name: z.string().min(1),
  kind: AttachmentKind,
  mimeType: z.string().min(1),
  data: z.string(),
})
export type NewAttachment = z.infer<typeof NewAttachment>
