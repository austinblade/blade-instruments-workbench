# Sessions

The core domain: conversations between a person and an Agent, as the
workbench sees them, whatever runtime runs them.

## Language

**Session**:
One conversation with an Agent in a Project. The Agent Runtime stores it,
and the workbench knows it by an opaque id.
_Avoid_: chat, thread, conversation (in names)

**Current Session**:
A Session whose Agent is running on the Host right now, whether it is
working or waiting. The Rail lists them above all Sessions.
_Avoid_: open session, active session, live session

**Agent**:
The model-driven worker in a Session, as a person meets it.
_Avoid_: pi, bot, assistant

**Prompt**:
What a person asks the Agent. Sent while a Run is going, it becomes a
**steer** (read at the next chance) or a **follow-up** (read when the Run
settles).
_Avoid_: input, query

**Run**:
One Prompt worked until the Agent settles: its Messages and Tool Calls.
_Avoid_: turn, job, task

**Message**:
A person's or the Agent's contribution to a Session, made of parts (text,
reasoning, images).
_Avoid_: entry, bubble

**Tool Call**:
The Agent using a tool: its name, arguments, progress and result.
_Avoid_: function call, tool use

**Question**:
The Agent asking the person something and waiting for the answer. Any
attached Client may answer, and the first answer wins.
_Avoid_: dialog, extension UI request

**Event**:
One thing that happened in a Session, from a closed set the workbench
defines.
_Avoid_: record, pi event

**Event Log**:
A Session's Events in order, kept by the Host so that a Client that was
away can catch up.
_Avoid_: history, stream

**Status**:
What a Session needs from a person, derived from its Events and never
stored. It is **working**, **blocked** (a Question is waiting), **unread**
(settled since the person last looked) or **idle**.
_Avoid_: state, attention
