# AGENTS.md

blade-instruments-workbench is a workbench for coding agents. It is a pnpm
monorepo with three apps:

- `apps/host`: a headless Node **Host** that runs Sessions.
- `apps/desktop`: an Electron **Desktop** shell.
- `apps/web`: a TanStack Start SPA, the **Workbench**, which is a Client
  of the Host.

Domain code lives in `contexts/`, shared contracts in `packages/`, the
outside world in `adapters/`, and optional capability in `extensions/`.
`docs/architecture.md` is the map.

**Where things stand:** the Features in `features/` are built: Prompt a
Session, Steer a Run, Choose a model, Sign in, Keep Sessions across Host
restarts, Answer a Question, Keep my Sessions in the Rail, Know when a
Session needs me, Name Sessions and Worktrees, Read a Transcript, See what the Agent did, Attach to a
Prompt, Use a skill, Recall a Prompt, Start a Session, Start as a Named Agent, Delegate to Subagents, Rework a conversation, Keyboard and search, The Canvas, Use the browser, Sandbox the Agent, Open the Workbench, See the context, and Keep the person's words. The Host runs the
pinned pi adapter, its Agents sandboxed under the pinned nono where it can
run, reaching only their providers, npm and GitHub (`WORKBENCH_SANDBOX`,
adr/0017); `WORKBENCH_RUNTIME=fake
pnpm host` gives canned replies. Tests use the Fake Runtime. Next is
driver's core, in the order of docs/plan.md's Phase 3, with one Extension
last. Build capabilities one Feature at a time with the owner, in the order
below.

## Commands

- `pnpm checks`: types, lint, formatting, dependency-cruiser and the
  catalogue's tags. The commit hook runs it.
- `pnpm test`: every Vitest project (unit, `@host`, `@web`, `@desktop`),
  ending on the Scenario count; `--project <name>` (or `'!name'`) runs
  some. `pnpm verify` is both. CI runs `@desktop` on macOS and the rest
  on Linux, then releases Desktop from main (adr/0011).
  `@desktop` builds the Workbench and launches Electron, with its windows
  hidden; on Linux it needs a display (`xvfb-run`).
- `pnpm build` builds the Workbench; `pnpm host` serves it;
  `pnpm desktop` opens it in Electron. `pnpm dev` is Vite's dev server on
  the running Host: start one first, then open the paired URL `pnpm pair`
  prints.
- The installed app is the owner's, and may be running you. From source,
  everything uses its own State Dir, `Workbench Dev` (Desktop's own data is
  beside it), so it never touches the app's. Never point
  `WORKBENCH_STATE_DIR` at the app's `Workbench`, or stop its processes.
- One Host, and one Desktop, per State Dir. From source, a Host's Version is
  a fingerprint of its code, so Desktop replaces a Host running other code.
  Every worktree shares `Workbench Dev`: set `WORKBENCH_STATE_DIR` to a
  folder of your own to run beside another worktree.
- An app packaged locally is the real app, State Dir and all: don't open it
  while the installed one is in use.
- First run: `pnpm install`, `pnpm nono` (the pinned nono, outside the
  tracked files), then `pnpm exec playwright install chromium`.
  `pnpm --filter @workbench/desktop smoke` checks Desktop's window by hand.
- `pnpm --filter @workbench/desktop package` builds Workbench.app, a DMG
  and a ZIP for Apple Silicon into `apps/desktop/release/` (adr/0011).
- `pnpm smoke` checks the pinned Agent Runtime against a local model.
  `pnpm e2e` builds the Workbench and uses it through Chromium, on a real
  Host running pinned pi against a local model. Both stay offline. Run them
  when a change reaches pi or crosses from the Workbench to the Agent.
- `scripts/checks.test.ts` proves each lint and dependency rule against
  `scripts/checks/fixtures/`. A new rule gets a bad fixture there.

## Domain-driven

- **Naming anything: read `CONTEXT-MAP.md` first.** It indexes the language
  by bounded context. A new term goes in its context's `CONTEXT.md` before
  it is a name in code.
- **The workbench owns its words.** pi's words appear only inside
  `adapters/pi`. Its glossary is pi's documentation, not ours.
- Decisions live in `docs/adr/`. Read the relevant one before "fixing" a
  deliberate choice. An ADR still `proposed` is not binding yet: ask.

## Rules

- **Imports follow `docs/architecture.md`'s dependency rules**
  (adr/0005), and the checks enforce them. Fix a failure the way its
  message says. Don't disable a rule or reach past a package's `exports`.
- **Contexts never import each other.** When one needs another, it declares
  a port, and `apps/host` wires the two.
- **Only `adapters/pi` knows pi** (adr/0003, 0004). Nothing else imports pi,
  starts it, reads its files or says its names.
- **Only the Process Runner starts a process** (adr/0008). Never import
  `node:child_process` or `node-pty` outside `adapters/processes-*`.
- **Runtime state lives in the Host's State Dir**, never in this repo and
  never in `~/.pi`. A sessions file or `.state/` here is a path bug, not a
  `.gitignore` line.
- **UI follows Blade Instruments UI** (adr/0007). Never edit
  `src/components/ui/` to pass a check. Generic components go upstream in
  `../blade-instruments-ui`.

## Building a capability

Work in this order: **design** on the design board, **requirements** as
Rules in its Feature, **tests** that run red, then **implementation** to
green. The owner agrees the design and the Rules before code. The spec
changes in the same commit as the behaviour. A fix inside an existing Rule
starts at a failing test.

`features/` is the catalogue of what the workbench can do (adr/0006): one
Gherkin Feature per capability, and every Scenario is run by `pnpm test`.

Work takes one of two tracks:

- **Paired** (the default when the owner asks in conversation): no ticket.
  Commit on the current branch, and leave nothing `@pending`.
- **Ticketed** (when the owner says to send it off): one GitHub issue per
  piece, with one worktree and one pull request each. Its Scenarios stay
  `@pending @issue-<n>` until they are built.

## Prior art

Port ideas, not code.

- driver (`../blade-instruments/apps/driver`) is what we are rebuilding.
  Its features are the target, and its shape is the lesson.
- pi-crust (`../pi-crust`) is where the practices come from: `features/`,
  `scripts/test.mjs` and its features skill.
