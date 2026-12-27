---
status: accepted
date: 2026-12-27
---

# The Design Board keeps Designs in the Project, and Extensions gain Settings, a data folder and a way to prompt

We are porting driver's design board as an Extension. In driver a Design
lives under pi's config root, the board sends a pinned Design Comment to
the Agent as the person's message, an Agent's turn is one undo step, and
`check` takes screenshots in a hidden Electron window. The Extension API
(adr/0009) had no place for any of that, so the port needs these
decisions.

## Decisions

- **A Design is a document of the Project.** It is saved in the Project's
  Design Folder, `.agents/designs` by default, next to `.agents/skills` and
  `.agents/agents`, as `<id>.json`. A Design here is a document someone may
  commit and review, not runtime state, so the rule that runtime state
  stays in the State Dir doesn't stop it. A Session in a Worktree uses the
  Worktree's folder, so a Design travels with its branch. What is runtime
  state stays in the State Dir: the Design History, and which Design each
  Session has open.
- **An Extension may declare Settings, as data.** A Manifest lists its
  Extension Settings: a key, a label, a description, a kind and a default.
  The only kind is `project-folder`, a folder inside the Project as a
  relative path. Settings draws them under the Extension's switch, the
  Host keeps each Project's choices beside its Enabled Extensions (shared
  by its Worktrees), and refuses a folder outside the Project. A Host Part
  gets the Settings as the Project chose them with every call.
- **An Extension has a data folder in the State Dir.** Every call into a
  Host Part carries `dataDir`, `<stateDir>/extensions/<id>`: its own,
  across Sessions, for state that is neither the Project's nor one
  Session's Artifacts.
- **A Tool Call names its Run.** `AgentToolCall.runId` is the same for
  every call of one Run, so an Extension can treat a turn as one thing (an
  Agent's turn is one step of a Design History).
- **A Web Part may send a Prompt as the person.** `ExtensionWebViewProps`
  gains `sendPrompt(text)`: the Workbench sends it to the Session as the
  person's queued Prompt, as the Composer would while the Agent works. It
  is only for something the person just did in the View (a Design Comment
  with "Send to agent" on). A Host Part still can't prompt a Session, nor
  start one (adr/0013).
- **`check` comes later, and screenshots only from Desktop.** Page errors
  are caught in the Web Part, so a check needs the Host to ask a Client
  that has the board open, which the API can't do yet. Screenshots need an
  offscreen renderer, which only Desktop has, and a Tool time limit longer
  than 15 seconds. They get their own ADR when we build `check`.

## Consequences

- The Extension API, the Host API (`ExtensionInfo.settings`,
  `set_extension_setting`) and every Host that serves them change
  together.
- A Project's `.agents/designs` shows in its git status. That is
  deliberate: a person decides whether to commit or ignore it.
- The Design History doesn't travel with a committed Design, and a Design
  edited outside the Workbench (a checkout, a merge) starts a new step
  from what is on disk.
