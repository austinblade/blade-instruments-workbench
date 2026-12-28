# Architecture

The processes, the packages, which way dependencies point, and where the
seams are. The reasons are in `docs/adr/` and the words in `CONTEXT-MAP.md`.

Status: **the first Features** (docs/plan.md, Phase 1). Prompt a Session
and Open the Workbench run end to end on the Fake Runtime: `host-api`,
`agent-runtime`, `host-client`, `contexts/sessions` and the three apps are
real. Every other package below that exists is a placeholder.

## Processes

```mermaid
flowchart LR
  subgraph desktop["apps/desktop (Electron)"]
    main["main: Connections, Host supervisor,<br/>native views"]
    win["window: apps/web,<br/>loaded from the Host"]
    main -- "preload: Desktop Bridge" --> win
  end
  browser["a browser<br/>(no Desktop Bridge)"]
  subgraph hostp["apps/host (Node, headless)"]
    api["Host API<br/>HTTP + WebSocket"]
    ctx["contexts"]
    api --- ctx
  end
  state[("State Dir")]
  agents(("agent processes<br/>pi --mode rpc"))
  main -. "starts or adopts" .-> hostp
  win -- "Host API" --> api
  browser -. "Host API" .-> api
  ctx --- state
  ctx -- "Process Runner" --> agents
```

- **Host** (`apps/host`): a headless Node process that runs the Sessions and
  keeps their Event Logs. It owns the State Dir, serves the Host API and the
  built Workbench, and outlives every window (adr/0001).
- **Desktop** (`apps/desktop`): Electron. It does four things:
  - starts a local Host, or adopts one that's already running: the one its
    Host Record names, if it answers its health check with that pid and
    Desktop's own Version. Any other it stops with the Stop command (then
    a signal) and replaces. The Host it starts is detached, and quitting
    Desktop leaves it running;
  - keeps the **Connections** (local, or remote by address and pairing token);
  - opens windows, and, as a Client of its Host, notifies the person and
    sets the Dock's badge when a Session needs them;
  - lends the Workbench native abilities through the **Desktop Bridge**:
    the browser view and pickers.

  It never runs a Session (adr/0002).
- **Workbench** (`apps/web`): TanStack Start in SPA mode, served by the
  Host it talks to. In a plain browser it has no Desktop Bridge, so it
  doesn't offer the Views that need one.
- **Agents**: one child process of the Host per open Session. Each is
  started through the Process Runner, so a sandbox can wrap it later
  (adr/0004, 0008). On a Claude Code model, the Agent's pi runs the
  person's Claude Code as its own child (adr/0012).

Continuous sessions come from the Host owning them: closing a window
detaches it. Remote sessions come from the Host API being the only seam: a
remote Host is another Connection, and nothing else changes.

## The monorepo

```
apps/                  composition roots: the only code that wires things together
  host/                composes contexts + adapters; serves the Host API and the Workbench build
  desktop/             Electron main + preload: Connections, Host supervisor, native views
  web/                 TanStack Start SPA: the Workbench, a Client of the Host
contexts/              bounded contexts: domain + use cases + the ports they need; no I/O
  sessions/            Sessions, Prompts, Runs, Questions, the Event Log, Status   (core)
  projects/            Projects, Project Settings, trust, which Extensions are on
  source-control/      changes, commits, worktrees, base branches
  terminals/           terminals and run configurations
  extensions/          the Extension registry, routing Agent Tools to Extensions, their documents
  sandbox/             the Process Runner port, Sandbox Policies; later Approvals, Audit Trails
packages/              published contracts and the shared kernel
  kernel/              ids, Result, errors, clock; no dependencies
  host-api/            the Host API: commands, events, reads, as schemas + types
  agent-runtime/       the Agent Runtime port, its contract suite, a fake runtime
  extension-api/       everything an Extension may see
  host-client/         the Host API client: attach, catch up, reconnect
  desktop-bridge/      what Desktop lends the Workbench (the preload's typed surface)
  local-host/          the local Host as this machine finds it: State Dir, Host Record, Claim, Version
adapters/              one port, one outside dependency each
  pi/                  pi behind the Agent Runtime port: the anticorruption layer
  processes-node/      the Process Runner unsandboxed (child_process, node-pty)
  processes-nono/      the Process Runner under the pinned nono, for the Agent (adr/0017)
  project-files/       projects' ProjectFolder port: git ls-files via the Process Runner, else a walk
  git/                 source-control's Repository port, over git via the Process Runner
  storage-fs/          the State Dir on disk
extensions/            optional capability, each enabled per Project
  <id>/                manifest, host part, web part, agent tools
features/              the capability catalogue (pi-crust's): Gherkin, one Feature per capability
scripts/               test.mjs: the catalogue check and the Scenario count;
                       checks.test.ts: every lint and dependency rule, proven on fixtures
docs/                  plan, architecture, ADRs
```

Every folder under `contexts/`, `packages/`, `adapters/` and `extensions/`
is a workspace package (`@workbench/<name>`). Its `package.json` `exports`
lists only its public entry points, so the rest of it can't be reached
(adr/0005).

## The four kinds of package

The layout makes dependency inversion visible: contexts declare ports,
adapters implement them, and apps choose which adapters fill which ports.

| Kind | Holds | May depend on | Never |
|---|---|---|---|
| `packages/` | Contracts that cross a seam, and the kernel | `kernel`, plus the edges drawn below | React, an app, a context |
| `contexts/` | A domain, its use cases and the ports it needs | `kernel`, `host-api`, the contract packages it consumes | Another context, an adapter, Node I/O, a third-party runtime |
| `adapters/` | One implementation of one port | That port's package, `kernel`, `sandbox`'s Process Runner port | An app, another adapter |
| `apps/` | Composition: build the graph, choose adapters, serve | Anything on their side of the process line | Another app |

## Dependency rules

An arrow points from the importer to what it imports. Every edge not drawn
is forbidden.

```mermaid
flowchart TB
  web[apps/web] --> hc[host-client] & bridge[desktop-bridge] & eapi[extension-api] & api[host-api]
  web -. "registry only" .-> extweb["extensions/*: web part"]
  web -. "vite.config.ts only" .-> lh[local-host]
  desk[apps/desktop] --> hc & bridge & lh
  host[apps/host] --> ctx["contexts/*"] & ad["adapters/*"] & api & lh
  host -. "registry only" .-> exthost["extensions/*: host part"]
  host -. "test/ only: the @host Seam" .-> hc
  ctx --> api & rt[agent-runtime] & eapi & k[kernel]
  ad --> rt & ctx
  exthost --> eapi
  extweb --> eapi
  hc --> api
  rt --> api
  eapi --> api
  api --> k
```

1. **pi is in one package.** Only `adapters/pi` depends on
   `@earendil-works/*`, starts pi, reads pi's files or says pi's names.
   Only `apps/host`'s composition root imports `adapters/pi`.
2. **Processes start in one place.** Only `adapters/processes-*` import
   `node:child_process` or `node-pty`. Everything else asks the Process
   Runner. `apps/desktop` starting the Host is the one exception, because
   Desktop is outside the Host (and so is its `@desktop` Seam, which starts
   Hosts and Electron).
3. **Electron is in one app.** Only `apps/desktop` imports `electron`. The
   Host runs under plain Node, so it can run on a server.
4. **The Workbench is only a Client.** `apps/web` never imports a context,
   an adapter or a Node built-in. It reaches the Host only through
   `host-client`, and Desktop only through `desktop-bridge`.
5. **Extensions see one API.** An Extension imports only `extension-api`,
   `host-api` and `kernel`, plus Blade Instruments UI in its web part. Apps
   import Extensions only in their registries (adr/0009).
6. **Contexts never import each other.** When the sessions context needs
   the tools of a Project's enabled Extensions, it declares a port in its
   own words, and `apps/host` wires that port to the extensions and
   projects contexts.
7. **Domain code is pure.** A context's `domain/` imports only `kernel`,
   `host-api` and itself. It gets time, randomness and I/O through ports.
8. **No cycles**, at any scale.

## Inside a context

```
contexts/sessions/
  CONTEXT.md           this context's words
  package.json         exports "." and "./testing"
  src/
    index.ts           the public interface: use cases and their types
    domain/            entities, values, pure rules (the Session, its Event Log, its name)
    application/       use cases, plus ports/ for what they need from outside
    testing/           fakes and builders for other packages' tests
```

- **Some reads are published.** The fold that reads a Conversation (and
  so its Status) from Events lives in `host-api`, not in a context, so the
  Host and every Client read the same Events the same way.
- **Dependencies point inward.** `application` imports `domain`, and
  `domain` imports nothing outward. A port is named for what the context
  needs (`SessionStore`, `ToolsForProject`), not for what satisfies it.
- **Interfaces are small and deep.** `index.ts` exports use cases, not the
  domain's internals. A use case takes its ports as arguments, so a test
  passes fakes and `apps/host` passes adapters.
- **Each file has one reason to change.** Lint caps files at 400 lines and
  complexity at 15. A file that outgrows the cap is split along a seam,
  never into a `utils` file.

## Inside the Workbench

```
apps/web/src/
  routes/              TanStack file routes: put modules on screen, nothing more
  modules/
    connection/        host-client, attach and catch-up, link status
    workbench/         Rail, Document, Canvas, Tabs (Blade Instruments UI's Workbench)
    sessions/          sessions by Project in the Rail, Status
    conversation/      the Transcript (host-api's fold over Events) and the Composer
    source-control/    the Changes view, commit, finish
    palette/           ⌘K
    settings/          preferences and Project Settings
    extensions/        mounts enabled Extensions' Views and routes their requests
  components/ui/       Blade Instruments UI via shadcn; never edited here
  registry.ts          which Extensions' web parts are compiled in
```

Each module has one `index.ts`. Modules import each other only through it,
and routes import modules, never the reverse.

## Seams and their adapters

A seam is real once it has two adapters, so each port below lists both.

| Port | Owned by | Adapters now | Later |
|---|---|---|---|
| Agent Runtime | `packages/agent-runtime` | fake runtime, `adapters/pi` | our own runtime |
| Process Runner | `contexts/sandbox` | `processes-node`, a recording fake | `processes-nono` |
| Project Folder | `contexts/projects` | `project-files`, a fake in its tests | — |
| Repository | `contexts/source-control` | `adapters/git`, fixture repos in tests | — |
| Stores | each context | `storage-fs`, in-memory | — |
| Host API transport | `packages/host-client` | WebSocket, in-memory | — |
| Desktop Bridge | `packages/desktop-bridge` | Electron preload, absent (a browser) | — |
| Extension host part | `packages/extension-api` | in-process | worker, sandboxed process |

## How it is proven

The catalogue follows pi-crust's practice (adr/0006):

- **Features** in `features/<area>/<verb-phrase>.feature`.
- **Seams.** Each Scenario runs at exactly one:
  - `@host`: the composed Host (`apps/host/src/start.ts`, as `main.ts`
    starts it) over the fake runtime, real files and real git, in a
    temporary home and State Dir, reached through `host-client` over a real
    WebSocket (`apps/host/test/world.ts`);
  - `@web`: the real Workbench in Vitest browser mode over an in-memory
    Host: a fake Host that speaks the Host API (`apps/web/test/fake-host.ts`),
    reached through `host-client`'s in-memory transport. It is a fake
    because the Workbench, its tests included, may not import a context or
    an app (rule 4);
  - `@desktop`: the Then is about what Desktop does with Hosts and
    windows. Real Electron, launched by Playwright's `_electron`, over a
    real Host on the Fake Runtime, as its own process, in a temporary home,
    State Dir and Electron user data (`apps/desktop/test/world.ts`). The
    Host is `apps/host/test/scripted-host.ts`: `main.ts`'s process
    (`run.ts`) on a Fake Runtime a test scripts over a second loopback
    port. Desktop runs it when `WORKBENCH_HOST_ENTRY` names it, and opens
    its windows hidden when `WORKBENCH_HIDE_WINDOWS=1`. Every Host a
    Scenario saw is stopped after it, and the Seam fails if one outlives
    its run. It builds the Workbench first; on Linux it needs a display.
- **Contract suites** for each port, run by every adapter. The Agent
  Runtime's suite (`@workbench/agent-runtime/contract`) runs against the
  fake runtime (`@workbench/agent-runtime/fake`), and in Phase 2 against a
  stand-in pi.
- **Unit tests** beside the code, as `*.test.ts`.
- **`scripts/test.mjs`** checks the catalogue, runs every Seam and fails on
  any Scenario that should have run and didn't.
