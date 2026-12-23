import type { Session } from "../domain/index.ts"
import type { WorktreeCatalog } from "./ports/index.ts"

/**
 * Where the Rail lists each Session: a Session whose folder is a Worktree
 * is listed with its repository and branch. Each is placed once, as it
 * joins the Host; the list is told again when one is.
 */
export function createPlacing(
  worktrees: WorktreeCatalog | undefined,
  notify: () => void
) {
  const placing = new Map<string, Promise<void>>()
  return {
    /** Find out whether `session`'s folder is a Worktree. */
    place(session: Session) {
      if (!worktrees) return
      const placed = worktrees.of(session.project).then(
        (worktree) => {
          if (!worktree) return
          session.worktree = worktree
          notify()
        },
        // Not a repository it can read: listed by its folder alone.
        () => {}
      )
      placing.set(session.id, placed)
    },

    /** Once `id` is placed, if it is being placed. */
    placed: (id: string) => placing.get(id) ?? Promise.resolve(),

    forget: (id: string) => void placing.delete(id),
  }
}
