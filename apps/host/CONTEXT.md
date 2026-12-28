# Host

The headless process and the seam its Clients cross (adr/0001).

## Language

**Host**:
The headless process that owns the Sessions, their Event Logs and the State
Dir, and serves the Host API. It outlives every window.
_Avoid_: daemon, server, backend

**Client**:
A program attached to a Host through the Host API: the Workbench in Desktop
or in a browser, later others.
_Avoid_: frontend, UI (as the process)

**Host API**:
Everything a Client and a Host say to each other, typed once in
`packages/host-api`.
_Avoid_: backend API, endpoints, routes

**Attach**, **Detach**:
A Client starting and stopping following a Session. Detaching never stops
the Session.
_Avoid_: connect, subscribe

**Epoch**:
One run of a Host. A Sequence means something only within its Epoch, so a
Client that sees a new Epoch takes a fresh state instead of a replay.
_Avoid_: generation, boot id, instance

**Sequence**:
An Event's number in its Session's Event Log. A Client attaches with the
last one it saw, and gets what it missed. An Epoch and a Sequence together
are a **Position**.
_Avoid_: cursor, offset

**Catch-up**:
What a Client attaching from a Position (an Epoch and a Sequence) gets: a
**replay** of the Events it missed, when the Host still has them on the
same Epoch, or else a **fresh state**, the Session's Conversation as it
stands.
_Avoid_: sync, snapshot (alone), resume

**Pairing**:
How a Client earns a Host's trust: a token the Host issues and the Client
presents on every connection.
_Avoid_: login, auth

**Version**:
Which build of the workbench a Host runs, as its health check reports it.
Whoever starts a Host says it; Desktop says its own. From source, it is a
fingerprint of the code a Host runs, so a change to that code is a new
Version.
_Avoid_: protocol version, build id

**Host Record**:
`host.json` in the State Dir: the running Host's pid, address and Version,
written once it listens and taken away when it stops. How Desktop finds a
Host to adopt.
_Avoid_: lock file, pid file, daemon.json

**Claim**:
`host.claim` in the State Dir: the pid of the Host that holds it, taken
before it listens. A second Host won't start on a State Dir a live Host
holds; a Claim whose Host has gone is taken over.
_Avoid_: lock, mutex

**Stop command**:
The Host API command that stops a Host. A Host stops only by it, a signal,
or (later) its idle policy; never because a window closed or Desktop quit.
_Avoid_: shutdown, kill

**State Dir**:
Where a Host keeps everything that is the workbench's: the Sessions' Event
Logs, the Default Model, Project Settings, Extension documents, the
private agent directory, the Host record. The installed app and a checkout
each have their own, so developing the workbench leaves the real one alone. It is
never in this repo and never in `~/.pi`.
_Avoid_: config root, `.state`, cache
