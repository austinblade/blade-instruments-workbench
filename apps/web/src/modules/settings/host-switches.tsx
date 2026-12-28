import type { HostClient } from "@workbench/host-client"
import { useEffect, useState } from "react"

import { Switch } from "@/components/ui/switch"
import { useHost } from "@/modules/connection"

import { Row } from "./row"

/*
 * The settings in General that the Host keeps for every Client, and acts on
 * itself: turning one off spends nothing.
 */

// Not made anew by a render, which would read the setting again.
const readSuggesting = (host: HostClient) => host.suggesting()
const readNaming = (host: HostClient) => host.naming()

/** Suggest a next Prompt: the Host asks for a guess when a Run settles. */
export const SuggestRow = () => (
  <HostSwitch
    id="settings-suggest-prompt"
    title="Suggest a next Prompt"
    on="When a Run finishes, the Agent guesses what you’ll ask next and shows it in the empty Composer. Tab takes it. Each guess is a short extra request to the Session’s Model."
    off="Off. Runs finish with an empty Composer, and no extra requests are made."
    read={readSuggesting}
    save={(host, on) => host.setSuggesting(on)}
  />
)

/** Name Sessions automatically: the Host asks for a Title, once a Session. */
export const NameRow = () => (
  <HostSwitch
    id="settings-name-sessions"
    title="Name Sessions automatically"
    on="When a new Session’s first Run finishes, the Agent gives it a short title, and its Worktree’s branch a name to match. Names you choose are kept. Each title is one short extra request to the Session’s Model."
    off="Off. Sessions are named by their first Prompt, and Worktrees keep the names they start with."
    read={readNaming}
    save={(host, on) => host.setNaming(on)}
  />
)

/** One of them: shown as it is once the Host has said. */
function HostSwitch({
  id,
  title,
  on: whenOn,
  off: whenOff,
  read,
  save,
}: {
  id: string
  title: string
  /** What it says while on, and while off. */
  on: string
  off: string
  read(host: HostClient): Promise<boolean>
  save(host: HostClient, on: boolean): Promise<void>
}) {
  const host = useHost()
  const [on, setOn] = useState<boolean>()
  useEffect(() => {
    let current = true
    read(host).then(
      (kept) => current && setOn(kept),
      () => {}
    )
    return () => void (current = false)
  }, [host, read])
  const turn = (next: boolean) => {
    setOn(next)
    save(host, next).catch(() => setOn(!next))
  }
  return (
    <Row
      title={title}
      titleId={id}
      says={on === false ? whenOff : whenOn}
      action={
        <Switch
          aria-labelledby={id}
          checked={on ?? false}
          disabled={on === undefined}
          onCheckedChange={turn}
        />
      }
    />
  )
}
