# blade-instruments-workbench

A desktop workbench for coding agents: sessions on the left, the
conversation in the middle, and an aside where the agent opens views beside
it. It is a fresh build of driver (`../blade-instruments/apps/driver`),
shaped from the start for what driver couldn't do:

- **Sessions that keep running** with no window open, and **sessions on
  another machine**, through one headless Host that any Client attaches to.
- **pi as a replaceable runtime**: the workbench speaks its own language,
  and pi sits behind an interface we could one day fill with our own.
- **Separate from global pi**: a pinned pi, with a private agent directory.
  Your `~/.pi` is never read or written.
- **Sandboxing and audit** (through [nono](https://nono.sh)) and **per-Project
  Extensions**, with their seams planned now and built later.

Electron, TypeScript, TanStack Start, and Blade Instruments UI
(`../blade-instruments-ui`).

## Where things stand

**The skeleton, its checks and the first Features are built (Phase 1), on
the Fake Runtime: no pi yet.**
The risky seams were spiked first (`spikes/`).

| You want to know | Read |
|---|---|
| The plan: phases, spikes, open questions | `docs/plan.md` |
| The shape: processes, packages, dependency rules, seams | `docs/architecture.md` |
| Why it is shaped this way | `docs/adr/` |
| What a word means | `CONTEXT-MAP.md`, then the context it points to |
| How to work on it | `AGENTS.md` |
