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

**Skill**:
A way of working a Session's Agent can follow, written down as a folder
with a SKILL.md: its name and description, then the instructions. The
Host keeps its own in its State Dir's skills folder, and a Project its
own in `.agents/skills`; a Session offers both, the Project's winning a
name both have, and none from anywhere else. One without a description
isn't offered. `/name` at the start of a Prompt asks the Agent to follow
it.
_Avoid_: command, prompt template, instructions, recipe

**Named Agent**:
An Agent written down as a folder with an AGENT.md: its name and
description, how it runs (its Model, Thinking Level, tools and time
limit), then its instructions. It is kept where a Skill is: the Host's in
its State Dir's agents folder, a Project's in `.agents/agents`, the
Project's winning a name both have, and none from anywhere else. Each is
**offered** to start a Session as, to delegate to, or both. One without a
description, or with a key a Named Agent doesn't have, isn't offered.
_Avoid_: agent definition, profile, persona, role, mode
