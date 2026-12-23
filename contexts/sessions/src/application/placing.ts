import type { Session } from "../domain/index.ts"
import type { FolderCatalog, WorktreeCatalog } from "./ports/index.ts"

/**
 * Where the Rail lists each Session: by its folder's real name, symlinks
 * followed, so a Session kept under a link joins its Project; and, if that
 * folder is a Worktree, with its repository and branch. Each is placed
 * once, as it joins the Host; the list is told again when one moves.
 */
export function createPlacing(
  {
    worktrees,
    folders,
  }: { worktrees?: WorktreeCatalog; folders?: FolderCatalog },
  notify: () => void
) {
  const placing = new Map<string, Promise<void>>()

  const place = async (session: Session) => {
    // A folder it can't read is listed by the name it was kept under.
    const real = await folders?.real(session.project).catch(() => undefined)
    let moved = false
    if (real && real !== session.project) {
      session.project = real
      moved = true
    }
    const worktree = await worktrees?.of(session.project).catch(() => null)
    if (worktree) {
      session.worktree = worktree
      moved = true
    }
    if (moved) notify()
  }

  return {
    /** Find `session`'s real folder, and whether it is a Worktree. */
    place(session: Session) {
      if (!worktrees && !folders) return
      placing.set(session.id, place(session))
    },

    /** Once `id` is placed, if it is being placed. */
    placed: (id: string) => placing.get(id) ?? Promise.resolve(),

    forget: (id: string) => void placing.delete(id),
  }
}
