# Source control

What a Session's work changed, and getting it committed and merged.

## Language

**Changes**:
The difference between a Project's working tree and its last commit, as a
person reviews it.
_Avoid_: diff (that is how it is drawn), modifications

**Commit**:
Recording staged Changes. Hooks always run, and only what is staged is
committed.
_Avoid_: save, checkpoint

**Worktree**:
A second working tree of a Project's repository, on its own branch, where a
Session works without touching the main tree. Made without a branch name,
it gets a generated one (`wb/calm-ridge`), which is renamed once for the
work in it (`wb/export-json`), unless it was pushed. Its folder keeps the
name it was made with.
_Avoid_: sandbox, copy

**Base Branch**:
The branch a Worktree's work is merged back into when it is finished.
_Avoid_: target, main (it need not be)

**Subagent Worktree**:
A Worktree made for one Subagent (contexts/sessions) whose tools change
files, branched from the current branch of the folder its delegating
Session works in (its HEAD commit, if detached). Its branch is
`subagent/<name>-<short>`, from the Agent's name and four random
characters. It is merged back into that folder only when asked: its
uncommitted Changes are committed, its branch is merged (fast-forward when
it can), and the Worktree and its branch are removed. A merge that cannot
happen is aborted and the Worktree kept; one that happened but whose
Worktree can't be removed is still merged, with a warning. A folder outside a repository has
none, and the Subagent works in the folder itself.
_Avoid_: scratch tree, child worktree
