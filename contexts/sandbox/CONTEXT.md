# Sandbox

How the Host starts processes, and later what they may touch and what they
did (adr/0008).

## Language

**Process Runner**:
The one way the Host starts a process. Each start names its Project and
its Purpose.
_Avoid_: spawner, launcher, exec

**Purpose**:
Why a process is started: `agent`, `sign-in`, `terminal`, `run`, `git`.
A Sandbox Policy is chosen per Purpose.
_Avoid_: kind, type

**Runtime Paths**:
The files and folders a process needs to run at all, whatever its Policy:
its executable, its packages, its own state. Its starter names them.
_Avoid_: needs (as a term; it is the field's name), grants, mounts

**Sandbox Policy**:
What a Project's processes may touch for one Purpose: files, network,
credentials, commands. "Project" is the Agent's (adr/0017); every other
Purpose's is "none".
_Avoid_: permissions, profile (nono's word for its file)

**Site**:
A host an Agent may reach through the sandbox, and a port when it is on
this machine, with whom it is for: a model provider, the local model,
npm or GitHub. The Agent Runtime names the Sites of the providers an
Agent is signed in to when it starts; every Agent also reaches npm's and
GitHub's. Nothing else is reached.
_Avoid_: domain, endpoint, allowlist

**Stand-in Credential**:
What a sandboxed Agent holds in place of a Credential the Host keeps: a
value shaped like it that is worthless anywhere else. The sandbox's proxy
swaps it for the Credential on its way to the one Site it is for, so the
Agent can use the Credential and never read it. A start names each
Credential it is given and where the Host keeps it; a Runner without a
sandbox gives the Credential itself.
_Avoid_: phantom (nono's word), fake key, placeholder

**Sandboxed**:
Said of an Agent whose process runs inside a Sandbox Policy other than
"none". The Host decides at start whether its Agents are.
_Avoid_: jailed, contained

**Sandbox View**:
The Canvas View that says what a Session's Agent may change, read and
reach, and what it can't: its Sandbox Policy, as the Host gave it to the
sandbox. The lock in the Composer opens it.

Reserved for when they are built: **Approval** (the sandbox asking the
person to allow an action) and **Audit Trail** (what a Session's processes
did, as the sandbox recorded it).
