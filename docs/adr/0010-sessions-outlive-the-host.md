---
status: accepted
date: 2026-12-20
---

# Sessions outlive the Host: the Host keeps their Event Logs, and the Agent resumes

A Session lives only in the Host's memory, so it is gone when the Host
stops. In development, Desktop replaces the Host after every code change
(its Version), so Sessions disappear many times a day. A Session should
outlive its Host, the way a pi session outlives the pi process.

## Decisions

- **The Event Log is the record.** The Host appends each Session's Events
  to `<State Dir>/event-logs/<session id>.jsonl` as it records them. On
  start, it reads every log and folds it back into a Session, so the Rail
  and the Documents are as they were. This works the same whatever the
  Agent Runtime is. Nothing is read back from pi's own session files to
  draw the conversation; only `adapters/pi` reads those.
- **The Agent resumes; the workbench doesn't replay the conversation into
  it.** The Agent Runtime port gains `resume(sessionId, directory, model)`.
  It reopens a Session the runtime opened before, with the Agent's memory
  of it. pi does this itself: a Session's id is already pi's
  own, so the adapter starts pi in the Project with `--session-id <id>`,
  in its private session dir (adr/0004). That resumes pi's session, or
  starts it if pi never wrote it (before a first Prompt). The smoke proves
  this on the pinned pi.
  - The Fake Runtime remembers nothing between Hosts, so on it a resumed
    Session starts with a blank memory. The Contract Suite checks resuming
    within one runtime.
  - A runtime that can't resume a Session says so. The Session then stays
    readable, but it can't be prompted.
- **A restored Session sleeps until it's used.** A restart starts no Agents.
  A Session's Agent wakes with `resume` on its next Prompt or model change.
  A person sees no difference except that the first reply takes slightly
  longer. Later, the idle policy (adr/0001) will put Agents to sleep the
  same way, rather than closing Sessions.
- **A Run the Host died in ends as Interrupted.** On start, a Session whose
  log ends mid-Run gets a `run_settled` Event marked interrupted. Its
  Transcript ends on an "Interrupted" mark, like "Stopped". Its Waiting
  Prompts are not sent then. They stay waiting, listed and removable, and
  go in order after the next Run a person starts; a waiting steer becomes a
  queued Prompt, since the Run it steered is over.
- **Epochs are unchanged** (adr/0001). A restarted Host has a new Epoch, so
  every Client catches up fresh. The Sequences in a log are only its order
  on disk.
- **Every Event is written, text deltas included,** with one append per
  Event and no fsync for each one. A crash can lose the last few Events.
  Folding then sees an unfinished Run and marks it Interrupted. Compacting
  logs is for later, when their size matters.

## Considered

- **Draw the conversation from pi's session file.** It is already on disk,
  but that would put pi's words into the sessions context, and the Fake
  Runtime and our own future runtime have no such file (adr/0003).
- **Replay the transcript into a fresh Agent.** That loses tool results,
  thinking and pi's compaction, and costs a whole context's worth of tokens
  on every wake.
- **Wake every Agent on start.** That would start one pi process per
  Session ever opened, on every restart.
- **SQLite.** That is a native dependency in both the Host and Electron's
  Node. Append-only JSONL is enough for one person's Sessions.

## Not now

- Deleting and archiving Sessions.
- Compacting Event Logs.
- Resuming a Session in another Project.
- Moving a Session between Hosts.
