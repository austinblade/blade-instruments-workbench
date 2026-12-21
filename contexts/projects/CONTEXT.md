# Projects

Where Sessions run, and what the person has decided for each place.

## Language

**Project**:
A working directory that Sessions run in, keyed by its path. A worktree
belongs to the Project of its repository.
_Avoid_: workspace, repo, scope

**Project Settings**:
What the person decided for a Project: which Extensions are Enabled, and
later its Sandbox Policy. The Host keeps them in its State Dir, and a
Project's repo can't change them.
_Avoid_: project config, workspace settings

**Project File**:
A file in a Project, named by its path relative to the Project's folder.
It is one the Project keeps: in a git repository, a file git ignores is not
a Project File. `@` in the Composer finds one by name.
_Avoid_: workspace file, source file, attachment
