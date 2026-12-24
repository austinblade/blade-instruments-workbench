import type { Skill } from "@workbench/host-api"
import { useEffect, useState, type KeyboardEvent } from "react"

import { useHost } from "@/modules/connection"

import { listKey } from "./list-keys"
import { compactCommand, skillAt, skillsLike, type Offered } from "./skills"

/**
 * The Skill I am naming at the start of a Prompt, if I am: the Session's
 * Skills it could be, with /compact among them in a Session, and which is
 * highlighted. Escape closes the list until I type again.
 */
export function useSkill({
  sessionId,
  project,
  text,
  caret,
  choose,
  compactable = false,
}: {
  sessionId?: string
  project?: string
  text: string
  caret: number
  choose: (name: string) => void
  /** Whether the Session has a context it could compact now. */
  compactable?: boolean
}) {
  const host = useHost()
  const query = skillAt(text, caret)
  const naming = query !== undefined
  const [offered, setOffered] = useState<Skill[]>()
  const [highlighted, setHighlighted] = useState(0)
  /** The text Escape closed the list on. */
  const [closedOn, setClosedOn] = useState<string>()

  useEffect(() => {
    setOffered(undefined)
    if (!naming) return
    if (!sessionId && !project) {
      setOffered([])
      return
    }
    let current = true
    const load = sessionId
      ? host.listSkills(sessionId)
      : host.listProjectSkills(project!)
    load.then(
      (skills) => current && setOffered(skills),
      () => current && setOffered([])
    )
    return () => {
      current = false
    }
  }, [host, sessionId, project, naming])
  useEffect(() => setHighlighted(0), [query])

  const open = naming && closedOn !== text && offered !== undefined
  const all: Offered[] = [
    ...(offered ?? []),
    ...(sessionId ? [compactCommand(compactable)] : []),
  ].sort((a, b) => a.name.localeCompare(b.name))
  const skills = open ? skillsLike(all, query) : []
  const noSkills = offered?.length === 0

  return {
    /** Whether the list is open: if nothing matches, only with no Skills. */
    open: open && (skills.length > 0 || noSkills),
    skills,
    /** The Session offers no Skills: the list says where to add one. */
    noSkills,
    highlighted,
    highlight: setHighlighted,
    /** Handle a key while the list is open: whether it was the list's. */
    keyDown(event: KeyboardEvent) {
      return (
        open &&
        listKey(event, {
          count: skills.length,
          highlighted,
          highlight: setHighlighted,
          choose: (at) => {
            const chosen = skills[at]!
            if (!chosen.command || !chosen.unavailable) choose(chosen.name)
          },
          close: () => setClosedOn(text),
        })
      )
    },
  }
}
