# Sessions

The core domain: conversations between a person and an Agent, as the
workbench sees them, whatever runtime runs them.

## Language

**Session**:
One conversation with an Agent in a Project. The Agent Runtime stores it,
and the workbench knows it by an opaque id. It is named by its first
Prompt, then by its Title, until a person **renames** it; then that name
is kept. A Fork with
no Prompt of its own yet carries its original's name until one is sent.
A Session whose folder is a Worktree (contexts/source-control) is listed
with its repository and branch, and is one of the repository's Project's
Sessions: archiving or deleting a Project's Sessions takes its Worktrees'
too. A Session is listed by its folder's real name, symlinks
followed, however it was kept.
_Avoid_: chat, thread, conversation (in names)

**Title**:
The few words an Agent gives its Session for what it is about, once, when
a Run settles of its own accord with nothing waiting. A Session a person
renamed gets none, nor does a Subagent's. Asking for it never enters the
Agent's memory. The first Session titled in a Worktree names the Worktree
too (contexts/source-control). The Host asks for one only if **Name
Sessions automatically** is on.
_Avoid_: summary, label, auto-name

**Pinned Session**:
A Session the person has pinned. It stays pinned until they unpin it,
whatever its Status or it is archived, and the Rail lists it above all
Sessions as well as under its Project.
_Avoid_: current session, favourite, starred

**Archived Session**:
A Session a person put out of the Rail's way, without losing it: its Run
stopped, unpinned, found only by filtering, and restored when they choose.
_Avoid_: hidden, closed, trashed

**Delete**:
Removing a Session from the Host for good: its Agent is stopped, and its
Event Log and what the Agent Runtime kept of it are gone. A Project's
folder is never touched.
_Avoid_: remove, close, trash

**Agent**:
The model-driven worker in a Session, as a person meets it. It can use the
Model Providers the Host has an Account with (contexts/accounts): a
waiting Agent picks up a new Sign-in at once, and a working one when its
Run settles, without an Event. A Session's Agent is the **Default Agent**
or a Named Agent (contexts/projects), such as a reviewer or a designer,
chosen when the Session starts and kept for its life.
_Avoid_: pi, bot, assistant

**Subagent**:
A Named Agent another Session's Agent started through a Delegation,
working in a Session of its own linked to that parent Session. It is
not a kind of Agent but the part one plays: the same Named Agent can
start a Session for a person or be a Subagent. A person can read, steer,
stop and answer it like any Session. One whose tools change files works
on a Subagent Worktree (contexts/source-control); once its parent's Agent
merges it, it is listed as merged.
_Avoid_: thread, child agent, delegate, worker (as a term)

**Delegation**:
An Agent handing work to one or more Subagents at once, each with its
own Brief. It ends when every one of them has settled, and their Reports
go back to the Agent that delegated, together.
_Avoid_: batch, lane, fan-out, spawn, task

**Brief**:
What the delegating Agent asks a Subagent to do: the first Prompt of the
Subagent's Session.
_Avoid_: task, instructions, handoff

**Report**:
What a Subagent hands back when it settles: its last Message. One whose
Run was stopped, interrupted or cut short is marked partial, never passed
off as finished.
_Avoid_: result, summary, output

**Prompt**:
What a person asks the Agent. Sent while a Run is going, it **steers**
(the Agent reads it after its current tool call, within the Run) or is
**queued** (sent when the Run settles, and starts the next Run).
_Avoid_: input, query, follow-up, then

**Attachment**:
What a Prompt carries besides its text: an image the Agent sees, or a
text file (up to 256 KB) whose text it reads. The Host keeps each one in
its State Dir, so it goes with a Prompt that waits and stays with the
Prompt in its Session. Not a Client's Attach, which is following a
Session.
_Avoid_: upload, file (for an image), enclosure

**Waiting Prompt**:
A steer the Agent hasn't read yet, or a queued Prompt whose Run hasn't
started. Every Client sees it, and a person can remove it until it is
delivered.
_Avoid_: pending message, queue item

**Stop**:
A person ending a Run before the Agent settles of its own accord. Nothing
waiting is sent: the waiting Prompts go back to the Composer of the Client
that stopped. The Run settles **stopped**.
_Avoid_: abort, cancel, interrupt

**Interrupted**:
How a Run ends when the Host stopped while it was going (adr/0010). A new
Host finds it cut off and settles it **interrupted**. Nothing waiting was
sent: the waiting Prompts still wait, as queued Prompts, for the next Run
a person starts.
_Avoid_: crashed, aborted

**Asleep**:
A Session a new Host restored whose Agent hasn't resumed yet. It reads as
it was; its Agent resumes when the Session is next prompted or its Model
changed. A restart wakes no Agent.
_Avoid_: suspended, closed, dormant

**Run**:
One Prompt worked until the Agent settles: its Messages and Tool Calls.
_Avoid_: turn, job, task

**Model**:
What a Session's Agent runs on: a model a signed-in Model Provider offers,
named by that provider and its id there. Chosen per Session, it applies
from the Agent's next model request, without restarting a Run.
_Avoid_: engine, LLM

**Thinking Level**:
How hard the Model thinks before it answers: off, minimal, low, medium,
high, xhigh or max. A Model supports some of them; asked for one it
doesn't, it runs at the nearest it does.
_Avoid_: effort, reasoning, budget

**Default Model**:
The Model and Thinking Level a new Session opens on unless the person
chooses another. Saving one changes no open Session.
_Avoid_: global model, preferred model

**Usage**:
What a Session has used, as its Agent reports it: how full the Model's
context is, in tokens, against its window and its Context Budget; how
many tokens its Model has read, written and taken from the cache; and
what the Session has cost. Unknown is absent, never zero. A Session is
listed with its Usage, so a Subagent's can be totalled without opening it.
_Avoid_: stats, spend

**Context Budget**:
The most context, in tokens, a Session carries before it compacts. It is
set in tokens, never as a share of the window, and is never more than the
window allows. One for the Host, with an override per Model (adr/0016).
_Avoid_: threshold, limit, reserve

**Compaction**:
The Agent replacing the older part of its context with a summary, so a
Session can go on. It happens at the Context Budget, when the provider
says the context is too long, or when a person asks. A Run doesn't stop
for it. The summary keeps every Prompt word for word, and the Event Log
keeps everything it replaced.
_Avoid_: summarisation, condensing, context reset

**Workbench Command**:
A `/name` at the start of a Prompt that the Host carries out itself,
rather than sending to the Agent: `/compact`, which compacts now, its
summary keeping what follows it. The Agent never reads one, and the
Session doesn't keep it as a Prompt. The `/` list offers it among the
Skills, and a Skill can't take its name.
_Avoid_: slash command, built-in skill

**Message**:
A person's or the Agent's contribution to a Session, made of parts (text,
reasoning, images). The Agent's is markdown.
_Avoid_: entry, bubble

**Thinking**:
What the Agent thought before it wrote or acted, as its model streamed
it, timed by the Host from when it started to when it ended. Kept in the
Event Log with the rest of the Conversation.
_Avoid_: reasoning (pi's and the providers' word), chain of thought

**Tool Call**:
The Agent using a tool: its name, what it acts on, its output, and how it
ended: the change it made to a file, as a patch, and a command's exit
code. The Host times it, and keeps how long the tool itself took. Each is
of a **Tool Kind**: it reads, changes a file, runs a command, searches, or
is another kind, whatever the Agent Runtime calls the tool.
_Avoid_: function call, tool use

**Progress**:
An Event the Host passes to Clients as it happens but doesn't keep in the
Event Log: a running Tool Call's output so far, or a Suggested Prompt.
What the Agent reads is the Tool Call's end, which is kept; when a Run is
stopped or the Host closes while a Tool Call runs, its last Progress is
kept in its place.
_Avoid_: partial result, update

**Suggested Prompt**:
The Agent's guess at a person's next Prompt, offered once a Run settles of
its own accord with nothing waiting. It is Progress: never kept, never in
the Agent's memory, and gone when the next Run starts. Only a person sends
it. The Host asks for one only if **Suggest a next Prompt** is on.
_Avoid_: suggestion, next message, reply suggestion, follow-up

**Question**:
The Agent asking the person something and waiting for the answer: to
choose one of its choices, to say yes or no, or to write text. Any
attached Client may answer, and the first answer wins. It closes
**unanswered** if a person dismisses it, its time limit runs out (by the
Host's clock), or its Run ends first; the Agent then goes on without an
answer. The Conversation keeps it, with its answer.
_Avoid_: dialog, extension UI request, prompt

**Event**:
One thing that happened in a Session, from a closed set the workbench
defines.
_Avoid_: record, pi event

**Event Log**:
A Session's Events in order, kept by the Host so that a Client that was
away can catch up, and kept in the State Dir so the Session outlives the
Host (adr/0010). Its first Event is the Session opening. It keeps a window
of the latest Events for replay; a Client away for longer, or from an
earlier Host, takes a fresh state instead.
_Avoid_: history, stream

**Conversation**:
A Session's Prompts, Messages and Tool Calls in order, and its Status, as
read from its Events: what a Client draws, and the fresh state the Host
sends. Every Session has one; it is never a name for the Session.
_Avoid_: history, chat

**Status**:
What a Session's Agent is doing, derived from its Events and never
stored. It is **working**, **blocked** (a Question is waiting) or **idle**.
_Avoid_: state, attention

**Unread**:
A Session whose Run finished on its own since a person last **read** it:
had it open, its Run settled, in a window in front of them. A Run they
stopped, or a restart interrupted, leaves nothing unread. Every Client
agrees, and it is kept across restarts.
_Avoid_: new, unseen, review

**Fork**:
A new Session started from an earlier point in another Session (before a
chosen Prompt), carrying only the Conversation and Agent memory before
that point and linked back to the original. Editing or retrying a Prompt
forks before it. The original Session is never altered.
_Avoid_: branch, rewind, split

**Clone**:
A new Session copied from the whole Conversation and Agent memory of
another Session as it stands, linked back to the original so a person can
continue in the copy without altering the original.
_Avoid_: duplicate, copy
