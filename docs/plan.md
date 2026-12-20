# Plan

Rebuild driver as a Host and its Clients, phase by phase. Each phase ends
with something usable and with its Scenarios green. The shape is in
`docs/architecture.md`, and the decisions are in `docs/adr/`.

## Phase 0: Decide and prove the risky seams

Before any scaffolding:

- **Accept or change** ADRs 0001–0009.
- **Spike: pi under our control.** Run the pinned pi with a private agent
  directory (`PI_CODING_AGENT_DIR` in the State Dir) as
  `pi --mode rpc`. Confirm three things:
  - sign-in works without touching `~/.pi`;
  - an adapter-supplied extension can register tools;
  - tool calls come back over the RPC stream.
- **Spike: nono.** Run `nono run --profile <policy> -- pi --mode rpc` with
  piped JSONL. Check that the framing survives, that the agent directory is
  writable, and that `nono audit show --json` shows the session.
- **Spike: Desktop loading the Workbench from the Host.** Electron loads a
  Start SPA build that a plain Node process serves on loopback, with the
  preload limited to that origin. Check that routing works without a
  `basepath`.

## Phase 1: The skeleton and its checks

- The pnpm workspace: TypeScript project references, and empty packages for
  each kind, wired to their `exports`.
- The checks:
  - `eslint-plugin-boundaries` and dependency-cruiser, with the rules from
    `docs/architecture.md`;
  - `max-lines` and `complexity`;
  - Blade Instruments UI's lint standards;
  - `scripts/test.mjs` (the catalogue check plus the Scenario count);
  - a commit hook that runs `pnpm checks`, and CI that runs `pnpm verify`.
- The first Feature, end to end on the Fake Runtime: Desktop starts a Host,
  a window attaches, a Session opens, a Prompt streams a reply.

## Phase 2: Real sessions that keep running

- `adapters/pi` passes the Contract Suite against a stand-in pi, and
  `pnpm smoke` runs it against the pinned pi.
- Sign in to pi from the Workbench.
- The Rail (Sessions by Project, Status), the transcript and composer,
  steer and follow-up, Questions, models and thinking levels.
- Continuous sessions: close the window and reopen it, and the Session
  catches up. The Host survives Desktop quitting.

## Phase 3: Extensions

- `extension-api`, the registries, and Extensions Enabled per Project.
- The Aside, and the Agent opening Views in it.
- Port driver's guis as Extensions, one at a time: files, previews, canvas,
  whiteboard, design board, walkthroughs, terminal.

## Phase 4: Source control

Changes, stage, discard, commit, Worktrees and finishing back to the Base
Branch.

## Phase 5: Remote

- Connections to a remote Host over a tunnel, and Pairing.
- The Workbench in a plain browser.
- Desktop-only Views hidden when there's no Desktop Bridge.

## Phase 6: Sandbox and audit

`adapters/processes-nono`, Sandbox Policies per Project and Purpose,
Approvals as a blocked Status, and Audit Trails beside the conversation.

## Later

- Extensions loaded from a Project's repo, with trust and isolation.
- Our own Agent Runtime.
- From driver: threads and delegation, the browser view, the tasks board,
  the skills editor, smart model routing, evals.

## Open questions

- **Packaging the Host.** Does it run on Electron's binary
  (`ELECTRON_RUN_AS_NODE`) on the desktop, and on Node on a server? Or do
  we ship Node?
- **Keeping the Host alive** past Desktop quitting: a launchd agent, or
  only while Desktop runs, at first?
- **The Event Log.** Is it in memory with a window, plus a fresh state from
  the runtime on a gap? Or is it persisted, so it survives a Host restart?
- **Schemas for the Host API.** Zod, Valibot, or types only?
