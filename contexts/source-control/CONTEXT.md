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
Session works without touching the main tree.
_Avoid_: sandbox, copy

**Base Branch**:
The branch a Worktree's work is merged back into when it is finished.
_Avoid_: target, main (it need not be)
