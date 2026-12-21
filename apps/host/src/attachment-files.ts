import { randomUUID } from "node:crypto"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { AttachmentStore } from "@workbench/sessions"

/**
 * What Prompts carry, in the State Dir: a folder per Session, a file per
 * Attachment, named by its id. The Event Log holds only what each is.
 */
export function attachmentFiles(stateDir: string): AttachmentStore {
  const folder = (sessionId: string) =>
    join(stateDir, "attachments", encodeURIComponent(sessionId))
  return {
    keep(sessionId, { data, ...attachment }) {
      const id = randomUUID()
      const bytes = Buffer.from(data, "base64")
      mkdirSync(folder(sessionId), { recursive: true })
      writeFileSync(join(folder(sessionId), id), bytes)
      return { id, ...attachment, size: bytes.length }
    },
    read(sessionId, attachmentId) {
      // An id is the Host's own: nothing else names a file here.
      if (!/^[\w-]+$/.test(attachmentId))
        throw new Error(`There is no Attachment ${attachmentId}`)
      return readFileSync(join(folder(sessionId), attachmentId)).toString(
        "base64"
      )
    },
    remove(sessionId) {
      rmSync(folder(sessionId), { recursive: true, force: true })
    },
  }
}
