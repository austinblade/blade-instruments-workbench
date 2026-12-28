import type { Event } from "@workbench/host-api"

import type { Session } from "../domain/index.ts"
import type {
  Agents,
  Clock,
  NamingStore,
  WorktreeNames,
} from "./ports/index.ts"

/** What naming needs from the rest of the sessions context. */
export type NamingNeeds = {
  agents: Agents
  clock: Clock
  setting: NamingStore
  /** Names Worktrees after their Sessions; none is named if absent. */
  worktreeNames?: WorktreeNames
  /** Every Session on the Host. */
  all(): Session[]
  /** Whether `session` is still one of the Host's. */
  kept(session: Session): boolean
  record(session: Session, event: Event): void
  /** A Session's Worktree is listed under another branch. */
  notify(): void
}

/**
 * Titles: once a person's Run settles of its own accord, with nothing
 * waiting to start the next, the Agent titles the Session, if Name Sessions
 * automatically is on and it has neither a Title nor a name a person gave
 * it. Its Worktree then takes its name from the first Session titled there.
 * What fails is tried again when the next Run settles: a name is never
 * worth an error.
 */
export function createNaming({
  agents,
  clock,
  setting,
  worktreeNames,
  all,
  kept,
  record,
  notify,
}: NamingNeeds) {
  const unnamed = (session: Session) => !session.titled && !session.renamed

  const title = async (session: Session) => {
    if (!unnamed(session)) return
    const text = (await agents.title(session.id))?.trim()
    // A person may have named it, or deleted it, while the Agent thought.
    if (text && kept(session) && unnamed(session))
      record(session, { type: "titled", title: text, at: clock.now() })
  }

  /** The Sessions that work where `session` does, itself among them. */
  const besides = ({ project, worktree }: Session) =>
    all().filter(
      (other) =>
        other.project === project ||
        (other.worktree?.repository === worktree?.repository &&
          other.worktree?.branch === worktree?.branch)
    )

  const nameWorktree = async (session: Session) => {
    const { worktree } = session
    if (!worktreeNames || !worktree || !kept(session)) return
    const there = besides(session)
    // An Agent at work there may be using the branch by its name.
    if (there.some(({ status }) => status !== "idle")) return
    const [first] = there
      .filter(({ titled }) => titled)
      .sort((a, b) => (a.titled?.at ?? 0) - (b.titled?.at ?? 0))
    if (!first?.name) return
    const branch = await worktreeNames.name(session.project, first.name)
    if (!branch) return
    // Any Session opened there meanwhile is listed under it too.
    for (const other of besides(session))
      other.worktree = { repository: worktree.repository, branch }
    notify()
  }

  const name = async (session: Session) => {
    await title(session)
    await nameWorktree(session)
  }

  return {
    /** `session`'s Run settled, as `settled` says. */
    settled(
      session: Session,
      {
        stopped,
        interrupted,
        outOfTime,
      }: Extract<Event, { type: "run_settled" }>
    ) {
      if (stopped || interrupted || outOfTime) return
      // A Subagent is known by its Agent and its Brief.
      if (session.delegatedBy || session.waiting.length) return
      if (!setting.read()) return
      name(session).catch(() => {})
    },

    /** Name Sessions automatically, as the sessions context offers it. */
    setting: {
      /** Whether a Session whose Run settles is given a Title. */
      naming: () => setting.read(),
      /** Turn it on or off. Open Sessions follow at once. */
      setNaming: (on: boolean) => setting.save(on),
    },
  }
}
