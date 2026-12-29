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
- **Built:** a Version that changes with the code, so a dev Desktop doesn't
  adopt a Host running stale source; one Host per State Dir (its Claim);
  `pnpm dev` on the running Host.
- The Host's idle policy (adr/0001).

## Phase 3: Driver's core, then one Extension

What driver does every day, as core Features, in this order; then the
Extension API with one Extension. Each is a Feature: design, Rules, red,
green.

1. **Built:** Answer a Question: the Agent's select, confirm, input and
   editor dialogs, above the Composer; any Client answers and the first
   wins; time limits kept by the Host. The smoke has the pinned pi ask one
   through a test extension. Nothing the workbench loads into pi asks yet:
   Questions come with its Extensions.
2. **Built:** Keep my Sessions in the Rail: by Project, most recently
   active first; square Status marks; Pinned; a menu to stop, rename,
   archive and delete; a filter that also finds archived Sessions. Unread
   comes with Attention.
3. **Built:** Know when a Session needs me: unread Sessions in the Rail,
   kept on the Host; Desktop, as a Client of its Host, notifies a
   Question or a finished Run unless it is in front, and badges the Dock
   with the Sessions waiting on you. A browser shows the Rail's marks only.
4. **A readable Transcript**, in two Features:
   - **Built:** Read a Transcript: Messages as markdown, code highlighted
     by language and copied, the Agent's Thinking (pi's, now kept as
     Events), copy a Message, follow the newest unless reading back.
   - **Built:** See what the Agent did: a command's output streaming
     (Progress, not kept) and its exit code, read, edit and write as
     diffs on Blade Instruments UI's Diff View, and folded Runs of Tool
     Calls.
5. **A richer Composer**, in three Features:
   - **Built:** Attach to a Prompt: images and text files by paste, drop
     or +, kept in the State Dir with their Prompt; `@` mentions of a
     Project's files (git's, or a walk of its folder), found by the
     projects context, its first package.
   - **Built:** Use a skill: `/` at the start of a Prompt lists the
     Session's Skills, from the Host's skills folder in the State Dir
     (pi's agent directory is private, adr/0004) and the Project's
     `.agents/skills`, taken as its Agent starts; Skills in Settings, and
     Show in Finder through the Desktop Bridge.
   - **Built:** Recall a Prompt: ↑ in an empty Composer, and ↓, through
     a Session's own Prompts, read from its Conversation, with what they
     carried.
6. **Built:** Start a Session (the New Session front door): a Composer
   with a tray underneath for Project, read-only git branch, Model and
   Thinking Level; recent Projects from Sessions, and an in-workbench
   folder browser over the Host's disk (no path typing); nothing opens on
   the Host until the first Prompt is sent.
7. **Built:** Rework a conversation: Prompt hover actions (Copy, Edit and
   send again, Send again, Fork from here) that fork before a Prompt into
   a new Session kept in the Rail with a `Forked from` link; Document
   Session menu (`⋯` in the footer strip) for Rename, Forks, Clone, and
   self-contained HTML export.
8. **Built:** Keyboard and search: `⌘K` Search palette across active and
   archived Sessions, Projects, and actions (with fuzzy match highlighting
   and keyboard navigation); global shortcuts (`⌘K`, `⌘N`, `⌘B`, `⌘,`,
   `⌘[`, `⌘]`); Rail chrome Search, Back, and Forward buttons wired to
   navigation history.
9. **Built:** The Canvas: the right side and its Tabs in `tabs` mode, with
   an inline `+` searchable tab picker popover, quiet empty state, maximize
   (`Esc` to restore), per-Document Tab and open-state persistence, `⌥⌘B`
   and Search palette toggling, and `useCanvas()`/`useCanvasView()` View
   registration (`hideEmpty` keeps it hidden until a Document offers Views).
10. **Built:** Source control: review, stage and discard Changes; start a
    Session in a Worktree; commit staged Changes; finish to the Base Branch.
11. **Built:** Terminal: interactive shells in a Canvas Tab, kept by the
    Host across window closes. Run Configurations are deferred.
12. **Built:** Extensions and Viewer. Settings enables compiled-in
    Extensions per Project; each new Session keeps its own offering
    (adr/0009). The Agent opens Markdown and sandboxed HTML from the
    Project or Session Artifacts in the Canvas. Each open document
    has its own Tab, with Preview and Source, and follows changes to its
    file. A Markdown Preview has editing controls, and task lists that tick.
13. **Building:** The Design Board (adr/0014), ported from driver: the
    Agent's `design` tool draws HTML Artboards on a Session's Current
    Design, kept in the Project's Design Folder; the board pans, zooms,
    presents, tweaks, takes Design Comments to the Agent, edits text in
    place and undoes from the Design History. `check` and screenshots
    come after, with their own ADR.
14. **Built:** The Browser (adr/0015), ported from driver and taken
    further: a web page in the Canvas that the person and the Agent share.
    The Agent opens, reads, clicks and types, in the background too, and
    asks once per Session before acting on any site but localhost.
15. **Agents that work for the Agent**, in two Features:
    - **Built:** Start as a Named Agent: the New Session tray offers the
      Host's and the Project's Agents, each bringing its Model and
      Thinking Level; a Session keeps its Agent for life and says so; and
      Settings shows the Agents, and why one can't be read.
    - **Built:** Delegate to Subagents: the Agent delegates to the Agents
      offered to it, each Subagent in a linked Session of its own (a
      writer on its own Worktree) that I can read, steer, stop and
      answer; their Reports come back together as a card, partial if
      unfinished; the Canvas shows the Subagents, what they're doing and
      what they've used; Briefs sized to finish without compacting; and
      a Subagent can't delegate.
16. **The Agent's context** (adr/0016), in two Features:
    - **Built:** See the context: the context meter in the footer, the
      Context Budget (by default the smaller of 400k and 80% of the
      window, set per Model in Settings › Context), Compact now, and a
      Compaction marked in the Transcript. A Run doesn't stop to compact.
    - **Built:** Keep the person's words: a Compaction keeps every Prompt
      word for word (clipped past 2k tokens, at most a quarter of the
      budget), the earlier summaries and the files read and changed, and
      summarises only the span it removes. On pi, Compact now during a
      Run compacts between turns.
    - Next, before anything more: measure how often Sessions compact,
      what a Compaction costs, and whether the Agent forgets after one.

Not now: web search and fetch (pi has none of its own, so the Agent works
without the web), checkpoints and rewinding code, and driver's other
Extensions.

## Release: the first public version

Built: the Update Feature, a packaged arm64 app with its icon, and CI
that releases each passing push to main, signed and notarized, to GitHub
Releases (adr/0011). The Host no longer prints its Pairing token
(`pnpm pair` does, when asked), and the README says the Host is
local-only and the Agent unsandboxed. Waiting:

- The release secrets set on this repo, and the first release from CI.
- The repo made public, so installed copies can read its Releases.
- The first upgrade rehearsed for real: install one release, push again,
  and Restart to update onto the next.

## Phase 4: Sandbox and audit

Before remote Hosts, because a Host reached from elsewhere must not run an
Agent that can read and change everything its person can (adr/0017). In
slices:

1. **The Agent sandboxed** (built): `adapters/processes-nono` on the
   pinned nono, the Policy "Project", `WORKBENCH_SANDBOX`, and the lock,
   the warning and the Sandbox View; its tools' caches; and nono shipped
   in Desktop.
2. **The network narrowed** (built): through nono's proxy, to the Sites
   of the providers signed in to, the local model's port, npm and GitHub,
   named in the Sandbox View; no names looked up.
3. Audit Trails beside the conversation.
4. Approvals as a blocked Status, then Sandbox Policies per Project.

## Phase 5: Remote

- Connections to a remote Host over a tunnel, and Pairing.
- The Workbench in a plain browser. A page without the Host's Pairing
  token, or with a stale one, says it isn't paired and how to pair,
  rather than showing an empty Workbench.
- Desktop-only Views hidden when there's no Desktop Bridge.

## Later

- Extensions loaded from a Project's repo, with trust and isolation.
- Our own Agent Runtime.
- Pinned Sessions (contexts/sessions/CONTEXT.md): the Rail's Pinned section,
  kept by the Host so every Client sees the same pins.
- From driver: web search and fetch, checkpoints, files, canvas cards,
  whiteboard, walkthroughs, threads, the
  tasks board, the skills editor, smart model routing,
  evals.

## Open questions

- **Surviving logout and reboot.** A detached Host already outlives
  Desktop (adr/0001). A launchd agent would only add surviving logout and
  reboot, or starting without Desktop. Do we want that, and when?
- ~~**Persisting the Event Log.**~~ Kept in the State Dir, and a restart
  resumes (adr/0010).
- ~~**Schemas for the Host API.**~~ Zod 4, in `packages/host-api`.
