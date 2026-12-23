---
status: accepted
date: 2026-12-22
---

# A Subagent is a Session, and Delegation is core

A Session's Agent should be able to hand work to Named Agents, and a person
should be able to watch that work. driver's threads were hidden processes,
run by an Extension, that showed a person a 20-line tail of their output.
So a person couldn't read what a thread did, steer it or answer it, and a
thread lost its work when the Host stopped. The workbench already has all
of that for a Session. So a Subagent is a Session, and Delegation is part
of the sessions context, not an Extension.

## Decisions

- **A Subagent is a Session of its own.** It is linked to the Session that
  delegated by a `delegatedBy` link on the Session, set when it opens. This
  is a different link from a Fork's or a Clone's: a Subagent copies no
  Conversation. A Subagent gets the Transcript, Steer, Stop, Questions,
  Unread, Usage, Worktrees and an Event Log that outlives the Host
  (adr/0010) for nothing. The Rail and the Canvas group Subagents under the
  Session that delegated.
- **Delegation lives in the sessions context, not in an Extension.**
  Extensions speak only in messages and can't start Sessions (adr/0009).
  Giving them that power would mean giving it to every Extension. The
  sessions context offers the Delegation tool to every Session's Agent
  beside the Extensions' tools, and starts Subagents with its own
  start-a-Session path.
- **Named Agents are read where Skills are read.** The projects context
  reads AGENT.md files from the Host's agents folder and a Project's
  `.agents/agents`, as it does SKILL.md files. The sessions context
  declares a port for the Named Agents a Session offers, and `apps/host`
  wires the two together (adr/0005). A key a Named Agent doesn't have is a
  problem shown in Settings, not ignored. That way a file written for
  another tool fails where a person can see it, rather than running with
  half its meaning.
- **The Agent isn't held up by a Delegation.** The Delegation Tool Call
  ends as soon as its Subagents start. When the last of them settles, their
  Reports reach the delegating Session as one Prompt, which is queued if
  that Session is working. The Agent goes on working meanwhile and never
  waits on or checks a tool. This also avoids the Agent Runtime's limit on
  how long a Tool Call may run (pi's is 15 seconds, in `adapters/pi`).
  A Delegation that waited inside a Tool Call would hit that limit.
- **The Host enforces a Named Agent's time limit, and partial is said out
  loud.** A Subagent stopped by a person, by its time limit or by a
  restart hands back what it had written so far, as a Report marked
  partial. The Reports are always delivered, so a Delegation is never left
  waiting on a Subagent that will never settle.
- **A Subagent that changes files gets its own Worktree.** One whose tools
  only read works in the delegating Session's folder. Changes are merged
  into that folder only when the Agent or a person asks.
- **One level deep.** A Subagent isn't offered Delegation. The link allows
  a tree later, but there is no bound on depth or cost for one yet.

## Considered

- **Keep driver's thread supervisor, as an Extension.** That would have
  meant a second process model beside Sessions, a second Transcript, and
  no restart story.
- **Wait for the Reports inside the Tool Call.** This is simpler for the
  Agent. But it hits the runtime's Tool Call limit, shows no progress, and
  holds the delegating Run open for as long as the slowest Subagent takes.
- **Make Subagent a kind of definition** (`.agents/subagents`). Named
  Agents are also started directly by a person (a reviewer, a designer).
  So "Subagent" names the part one plays, and `offered` says which parts
  it may play.
- **Pass a Subagent's Questions through the delegating Agent.** That puts
  a model between the person and the answer. A Subagent's Question waits
  for the person in the Subagent's own Session, and the delegating Session
  shows that it needs them.

## Not now

- Subagents that delegate.
- Spend and token budgets, beyond the time limit.
- A Project replacing the Default Agent.
- Importing driver's or other tools' agent files.
- Subagents running on another Host or in a sandbox (Phases 4 and 5).
