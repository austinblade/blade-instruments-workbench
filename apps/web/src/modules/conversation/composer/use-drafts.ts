import { useState } from "react"

import { attach, type Draft, type Taking } from "./attaching"

/**
 * What the Composer will attach to its next Prompt, and why the last file
 * it was handed wasn't attached, if one wasn't.
 */
export function useDrafts(model: Taking | undefined) {
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [refused, setRefused] = useState<string>()
  return {
    drafts,
    refused,
    /** Attach what of `files` can be: the rest are refused, and say why. */
    async add(files: File[]) {
      if (!files.length) return
      const { attached, refused } = await attach(files, model)
      setDrafts((kept) => [...kept, ...attached])
      setRefused(refused)
    },
    /** Put back what a Stop returned, ahead of what is attached now. */
    restore(returned: Draft[]) {
      if (returned.length) setDrafts((kept) => [...returned, ...kept])
    },
    remove(at: number) {
      setDrafts((kept) => kept.filter((_, i) => i !== at))
    },
    removeLast() {
      setDrafts((kept) => kept.slice(0, -1))
    },
    clear() {
      setDrafts([])
      setRefused(undefined)
    },
  }
}

export type Drafts = ReturnType<typeof useDrafts>
