import type { Attachment } from "@workbench/host-api"
import { FileTextIcon, XIcon } from "lucide-react"
import { useEffect, useState } from "react"

import {
  Attachment as Chip,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { useHost } from "@/modules/connection"

import { describe } from "./composer/attaching"

/**
 * What a Prompt carries, as a chip: an image by its picture, a text file
 * by an icon, each with its name, kind and size; and Remove, while it is
 * still the Composer's.
 */
export function AttachmentChip({
  attachment,
  picture,
  remove,
}: {
  attachment: Pick<Attachment, "name" | "kind" | "size">
  /** The image's picture, as a URL; none while it loads. */
  picture?: string
  remove?: () => void
}) {
  const { name, kind } = attachment
  return (
    <Chip size="sm" data-attached={name} data-kind={kind}>
      <AttachmentMedia variant={kind === "image" ? "image" : "icon"}>
        {kind === "image" ? (
          picture && <img src={picture} alt="" />
        ) : (
          <FileTextIcon />
        )}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
        <AttachmentDescription>{describe(attachment)}</AttachmentDescription>
      </AttachmentContent>
      {remove && (
        <AttachmentActions>
          <AttachmentAction aria-label={`Remove ${name}`} onClick={remove}>
            <XIcon />
          </AttachmentAction>
        </AttachmentActions>
      )}
    </Chip>
  )
}

/** A kept image's picture, read from the Host once it is shown. */
export function useKeptPicture(sessionId: string, attachment: Attachment) {
  const host = useHost()
  const [picture, setPicture] = useState<string>()
  const { id, kind, mimeType } = attachment
  useEffect(() => {
    if (kind !== "image") return
    let shown = true
    host.readAttachment(sessionId, id).then(
      (data) => shown && setPicture(`data:${mimeType};base64,${data}`),
      () => {}
    )
    return () => {
      shown = false
    }
  }, [host, sessionId, id, kind, mimeType])
  return picture
}

/** A sent Prompt's Attachments, under its text. */
export function KeptAttachments({
  sessionId,
  attachments,
}: {
  sessionId: string
  attachments: Attachment[]
}) {
  return (
    <div className="flex max-w-full min-w-0 flex-wrap justify-end gap-2">
      {attachments.map((attachment) => (
        <Kept
          key={attachment.id}
          sessionId={sessionId}
          attachment={attachment}
        />
      ))}
    </div>
  )
}

function Kept({
  sessionId,
  attachment,
}: {
  sessionId: string
  attachment: Attachment
}) {
  const picture = useKeptPicture(sessionId, attachment)
  return <AttachmentChip attachment={attachment} picture={picture} />
}
