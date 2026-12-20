# Sandbox

How the Host starts processes, and later what they may touch and what they
did (adr/0008).

## Language

**Process Runner**:
The one way the Host starts a process. Each start names its Project and
its Purpose.
_Avoid_: spawner, launcher, exec

**Purpose**:
Why a process is started: `agent`, `terminal`, `run`, `git`. A Sandbox
Policy is chosen per Purpose.
_Avoid_: kind, type

**Sandbox Policy**:
What a Project's processes may touch for one Purpose: files, network,
credentials, commands. It is "none" until a sandbox is built.
_Avoid_: permissions, profile (nono's word for its file)

Reserved for when they are built: **Approval** (the sandbox asking the
person to allow an action) and **Audit Trail** (what a Session's processes
did, as the sandbox recorded it).
