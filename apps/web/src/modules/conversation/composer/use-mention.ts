import { useEffect, useState, type KeyboardEvent } from "react"

import { useHost } from "@/modules/connection"

import { listKey } from "./list-keys"
import { mentionAt } from "./mentions"

/** How long typing rests before the Project is searched. */
const SETTLE_MS = 120

/**
 * The mention of a Project File I am writing at `caret`, if I am: the
 * files it could be, and which is highlighted; or, once the Project has
 * been searched, that nothing matched. Escape closes the list until I type
 * again.
 */
export function useMention({
  project,
  text,
  caret,
  choose,
}: {
  project: string | undefined
  text: string
  caret: number
  choose: (path: string) => void
}) {
  const host = useHost()
  const writing = mentionAt(text, caret)
  const query = writing?.query
  const [found, setFound] = useState<string[]>([])
  /** The query `found` answers, once the Project has been searched. */
  const [searched, setSearched] = useState<string>()
  const [highlighted, setHighlighted] = useState(0)
  /** The text Escape closed the list on. */
  const [closedOn, setClosedOn] = useState<string>()

  useEffect(() => {
    if (query === undefined || !project) return setFound([])
    let current = true
    const timer = setTimeout(() => {
      host.findFiles(project, query).then(
        (files) => {
          if (!current) return
          setFound(files)
          setSearched(query)
          setHighlighted(0)
        },
        () => current && setFound([])
      )
    }, SETTLE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [host, project, query])

  const answered =
    query !== undefined && closedOn !== text && searched === query
  const open = answered && found.length > 0
  const files = open ? found : []

  return {
    files,
    /** What I am mentioning matches no file: the query, if so. */
    unmatched: answered && found.length === 0 ? query : undefined,
    highlighted,
    highlight: setHighlighted,
    /** Handle a key while the list is open: whether it was the list's. */
    keyDown(event: KeyboardEvent) {
      return (
        open &&
        listKey(event, {
          count: files.length,
          highlighted,
          highlight: setHighlighted,
          choose: (at) => choose(files[at]!),
          close: () => setClosedOn(text),
        })
      )
    },
  }
}
