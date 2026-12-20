# Plan

Rebuild driver as a Host and its Clients, phase by phase. Each phase ends
with something usable and with its Scenarios green. The shape is in
`docs/architecture.md`, and the decisions are in `docs/adr/`.

## Phase 0: Decide and prove the risky seams (done)

- ADRs 0001–0009 accepted.
- Three spikes, each with its `FINDINGS.md`, folded into the ADRs:
  - `spikes/pi-private/`: pinned pi over RPC with a private agent
    directory, sign-in through the SDK, workbench tools from an extension
    (adr/0004);
  - `spikes/nono/`: pi's RPC under `nono run`, the sandbox, audit and
    approvals (adr/0008);
  - `spikes/desktop-host/`: Electron loading the Start SPA from a plain
    Node Host, with resume across restarts (adr/0001, 0002).

The spikes are throwaway: port what they learned, not their code.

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
- The first Features, end to end on the Fake Runtime (done):
  - Prompt a Session (`features/sessions/prompt-a-session.feature`): a
    window attaches, a Session opens, a Prompt streams a reply.
    `pnpm host` serves it with a canned reply.
  - Open the Workbench (`features/desktop/open-the-workbench.feature`):
    Desktop adopts a running Host of its own Version, or stops it and
    starts one, detached; quitting Desktop leaves the Host and its Runs
    going. Proven at the `@desktop` Seam.

## Phase 2: Real sessions that keep running

- **Built:** `adapters/pi` passes the Contract Suite against stand-ins;
  `pnpm smoke` runs it against the pinned pi and a local model.
- **Built:** Sign in through Settings. API key and OAuth steps are covered
  offline; real provider OAuth is not exercised in the suite.
- **Built:** Steer a Run: steer, queue, remove a Waiting Prompt, and Stop,
  on the Fake Runtime and on pi (the smoke checks pi reading steers and
  giving them back).
- **Built:** Choose a model: the model and thinking pickers on the
  Composer, Save as default, and the usage readout, on the Fake Runtime and
  on pi (the smoke checks a Model chosen mid-Run is used from the next
  request; `pnpm e2e` chooses one through the Workbench).
- **Built:** Keep Sessions across Host restarts (adr/0010): Event Logs in
  the State Dir, Sessions restored asleep, pi resumed with its memory,
  and a Run cut off by a restart ends Interrupted (the smoke and
  `pnpm e2e` restart on the pinned pi).
- The Rail (Sessions by Project, Status), Questions.
- Continuous sessions: close the window and reopen it, and the Session
  catches up. (The Host already survives Desktop quitting: Phase 1.)
- **Built:** a Version that changes with the code, so a dev Desktop doesn't
  adopt a Host running stale source; one Host per State Dir (its Claim);
  `pnpm dev` on the running Host.
- The Host's idle policy (adr/0001).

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
- Pinned Sessions (contexts/sessions/CONTEXT.md): the Rail's Pinned section,
  kept by the Host so every Client sees the same pins.
- From driver: threads and delegation, the browser view, the tasks board,
  the skills editor, smart model routing, evals.

## Open questions

- **Surviving logout and reboot.** A detached Host already outlives
  Desktop (adr/0001). A launchd agent would only add surviving logout and
  reboot, or starting without Desktop. Do we want that, and when?
- ~~**Persisting the Event Log.**~~ Kept in the State Dir, and a restart
  resumes (adr/0010).
- ~~**Schemas for the Host API.**~~ Zod 4, in `packages/host-api`.
