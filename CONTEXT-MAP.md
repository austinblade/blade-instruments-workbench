# Context map

The workbench's language, by bounded context. **Naming anything: read this
first.** A new term goes in its context's `CONTEXT.md` before it is a name
in code. The workbench owns its words. pi's words stay inside
`adapters/pi`.

## Contexts

### The core

- [Sessions](contexts/sessions/CONTEXT.md): Session, Title, Pinned Session,
  Archived Session, Delete, Agent, Subagent, Delegation,
  Brief, Report, Prompt, Attachment, Waiting Prompt, Stop, Interrupted, Asleep, Run, Model, Thinking Level, Default
  Model, Usage, Context Budget, Compaction, Workbench Command, Message, Thinking, Tool Call, Tool Kind, Progress, Suggested
  Prompt, Question,
  Event, Event Log,
  Conversation, Status, Unread, Fork, Clone.

### Supporting

- [Accounts](contexts/accounts/CONTEXT.md): Model Provider, Account,
  Sign-in, Method, Credential.
- [Projects](contexts/projects/CONTEXT.md): Project, Project Settings,
  Project File, Skill, Named Agent.
- [Source control](contexts/source-control/CONTEXT.md): Changes, Commit,
  Worktree, Base Branch.
- [Terminals](contexts/terminals/CONTEXT.md): Terminal, Run Configuration.
- [Extensions](contexts/extensions/CONTEXT.md): Extension, Manifest, Agent
  Tool, Host Part, Web Part, Enabled.
- [Sandbox](contexts/sandbox/CONTEXT.md): Process Runner, Purpose, Sandbox
  Policy, Site (Approval and Audit Trail are reserved).

### Generic, behind a port

- [Agent Runtime](packages/agent-runtime/CONTEXT.md): Agent Runtime,
  Adapter, Contract Suite, Fake Runtime.

### Processes and the window

- [Host](apps/host/CONTEXT.md): Host, Client, Host API, Attach, Detach,
  Epoch, Sequence, Position, Catch-up, Pairing, Version, Host Record, Stop
  command, State Dir.
- [Desktop](apps/desktop/CONTEXT.md): Desktop, Connection, Desktop Bridge,
  Adopt, Update.
- [Workbench](apps/web/CONTEXT.md): Workbench, Rail, Document, Transcript,
  Prose, Composer, Mention, Session menu, Search palette, View, Canvas,
  Tab, Settings, Set up page.

### How we work

- [Catalogue](features/CONTEXT.md): Capability, Feature, Rule, Seam,
  Pending.

### Upstream

- **pi**: its own documentation, in the pinned package under
  `adapters/pi`. It is read only there.
- **Blade Instruments UI** (`../blade-instruments-ui`): tokens, type
  styles, and component names (Workbench, ActivityBar, SidePanel,
  Message…).
- **Gherkin**: feature, rule, scenario, step, tag.

## Relationships

- **Sessions → Agent Runtime: customer–supplier.** The port is shaped by
  what Sessions need, not by what pi offers (adr/0003).
- **Agent Runtime → pi: anticorruption layer.** `adapters/pi` translates in
  both directions, and nothing of pi's crosses untranslated.
- **Accounts → Agent Runtime: customer–supplier**, as Sessions is. The
  Agent Runtime keeps the Credentials. Accounts and Sessions never talk: a
  new Account reaches a Session's Agent through the Agent Runtime.
- **Sessions → Extensions and Projects: through ports.** Sessions asks for
  "the Agent Tools for this Project". `apps/host` answers from Projects
  (what's Enabled) and Extensions (what each declares).
- **Every context → Sandbox: through the Process Runner port.** Only Sandbox
  decides how a process starts (adr/0008).
- **Workbench → Host: published language.** The Host API (`host-api`) is
  the only thing they share (adr/0001).
- **Extensions → the workbench: published language.** `extension-api` is
  all an Extension sees (adr/0009).
- **Workbench → Blade Instruments UI: conformist** (adr/0007).

## Words that change meaning across a boundary

| Word | Means here | Not |
|---|---|---|
| Session | A Session, owned by the Agent Runtime | pi's session file; a login; "chat" (driver's word, retired) |
| Account | A Model Provider the Host is signed in to | a person's account on the workbench (there is none); Pairing |
| Sign-in | Getting an Account from a Model Provider | Pairing (a Client earning a Host's trust) |
| Extension | A workbench Extension in `extensions/<id>/` | a pi extension (an `adapters/pi` detail); a browser extension |
| Host | Our headless process | pi's "host" (the app embedding pi); a server machine |
| Run | One Prompt worked until the Agent settles | starting a Run Configuration (say "start") |
| Tool | An Agent Tool, when an Extension declares it | a Workbench menu item |
| Profile | — (unused) | nono's policy file (say "Sandbox Policy") |
