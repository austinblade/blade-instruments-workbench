# pi adapter

`createPiRuntime` composes one pinned RPC child per open Session with
short-lived Accounts children. Both start via the Process Runner, share a
private agent directory within the Host's State Dir, and stop by closing
stdin. The Accounts runner projects provider data and interaction steps, not
Credentials or raw provider diagnostics. After Sign-in or Sign-out, idle
Sessions refresh their model lists immediately; running Sessions wait until
the Run settles. The refresh command never enters the model's conversation.

`resume` starts a child with `--session-id <id>` in the Session's folder,
so pi reloads its own session file (adr/0010). The adapter never lists
pi's sessions itself: the Host knows its Sessions from their Event Logs.
The Accounts port supports a single API key, browser sign-in, and device
code sign-in. Multi-field provider forms are not offered.

pi's dialogs (select, confirm, input, editor) arrive as Questions
(`questions.ts`), each with the dialog's id; an answer goes back as pi's
response. pi gives up on a dialog itself when its timeout passes and drops
a late response, so the Host keeps the time limit. Forgetting a Session
stops its child and removes pi's file of it (`session-files.ts`). `extensions` loads more
pi extensions into every child: the workbench's own, never a Project's.

A Session's Skills reach pi as `--skill <SKILL.md>` each, beside
`--no-skills`, so its Agent is offered those and none from the person's
home folder. pi names a Skill by its SKILL.md's `name`, or else its
folder. A Prompt or steer that starts with `/name` of one of them is sent
as pi's `/skill:name` and the rest (`prompt-message.ts`); pi reads the
Skill into the message, and that is the message it echoes as the steer
it reads, so the translation matches the expanded form back to what the
person wrote. Any other text, `/usr/bin …` included, goes as written.

A Prompt's Attachments reach pi in one message (`prompt-message.ts`):
images as pi's images, a text file's text after the Prompt's own in a
`<file name>` block. pi echoes that message as the steer it reads, and
gives it back from `clear_queue`, so the translation maps it back to what
the person wrote. A Model sees images when pi's `input` names them.

## Verification

- `pnpm verify` runs the full Agent Runtime Contract Suite through the
  composed adapter, with recorded Session RPC replies and a scripted
  Accounts child. It also tests the Accounts runner and Process Runner.
- `pnpm smoke` uses the pinned package with a synthetic temporary HOME,
  a synthetic API key, and a local fake model. It checks reply streaming,
  tools, stop, steering (and taking steers back), choosing a model
  mid-Run, usage, thinking (the local model streams `reasoning_content`),
  a Question asked by a test extension (`smoke/asking.ts`)
  and answered, Skills (`smoke/skills.ts`: a Session's skill read into
  a Prompt and a steer, one in the synthetic HOME's `~/.agents/skills`
  reaching the model nowhere, and `/usr/bin …` sent as written),
  resuming a Session on a new runtime with its memory, forgetting a Session (its child and file gone), API-key sign-in and
  sign-out, refresh, Claude Code (the pinned claude bridge loaded, and a
  fake `claude` from `smoke/fake-claude/` signing in and out, adr/0012),
  and shutdown.
  The Node smoke's guard checks
  that its client connects only to the local model; it is not a sandbox.
- The recorded replies have no thinking, so the stand-in streams it as
  pi's `docs/json.md` says a thinking block does; the smoke proves pi
  really does.
- `pnpm smoke --capture` recaptures the eight wire fixtures. Dynamic IDs,
  paths and times are normalized, and system prompts are omitted.
