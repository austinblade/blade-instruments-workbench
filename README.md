# blade-instruments-workbench

A desktop workbench for coding agents: sessions on the left, the
conversation in the middle, and a canvas where the agent opens views beside
it. It is a fresh build of driver (`../blade-instruments/apps/driver`),
shaped from the start for what driver couldn't do:

- **Sessions that keep running** with no window open, and **sessions on
  another machine**, through one headless Host that any Client attaches to.
- **pi as a replaceable runtime**: the workbench speaks its own language,
  and pi sits behind an interface we could one day fill with our own.
- **Separate from global pi**: a pinned pi, with a private agent directory.
  Your `~/.pi` is never read or written.
- **A sandboxed Agent** (through [nono](https://nono.sh)): it changes its
  Project and its tools' caches, and can't read the rest of your home.
  Audit, network limits and **per-Project Extensions** come later.

Electron, TypeScript, TanStack Start, and Blade Instruments UI
(`../blade-instruments-ui`).

## Where things stand

Prompt a Session, Steer a Run, Choose a model, Sign in, Open the Workbench,
and Sessions that outlive the Host are built. The Host runs the pinned pi adapter: run `pnpm desktop` (or
`pnpm build`, `pnpm host`, then open the URL `pnpm pair` prints), and sign
in under Settings → Accounts.
`WORKBENCH_RUNTIME=fake` gives the Fake Runtime's canned replies instead; a
Prompt that starts "ask" has it ask a Question first.

`pnpm verify` runs the contract against wire stand-ins. `pnpm smoke` runs
the pinned adapter against a local model with no real credentials, and
`pnpm e2e` uses the built Workbench through Chromium on a Host running it.

> [!WARNING]
> **The Host is local-only, and the Agent's sandbox is a first cut.**
> The Host listens on 127.0.0.1 and lets in only a Client with its Pairing
> token; there is no remote access yet. The Agent runs under nono on macOS
> and Linux: it changes its Project and its tools' caches, and can't read
> the rest of your home. But it reaches the whole network, and the caches
> it changes are shared with what you run, so a poisoned package there
> escapes the sandbox (adr/0016). Where nono can't run, the Agent runs as
> you, and the lock in the Composer says so. Point it only at Projects you
> would let it change.

| You want to know | Read |
|---|---|
| The plan: phases, spikes, open questions | `docs/plan.md` |
| The shape: processes, packages, dependency rules, seams | `docs/architecture.md` |
| Why it is shaped this way | `docs/adr/` |
| What a word means | `CONTEXT-MAP.md`, then the context it points to |
| How to work on it | `AGENTS.md` |

## Install

Workbench for macOS on Apple Silicon is at
[workbench.bladeinstruments.com](https://workbench.bladeinstruments.com):
download the DMG and drag Workbench to Applications. It is signed and
notarized, and updates itself: a new version downloads in the background
and installs when you choose Restart to update in Settings. The page is
`site/`, a Cloudflare Worker.

## License

The Workbench is licensed under the [GNU Affero General Public License,
version 3 only](LICENSE) (`AGPL-3.0-only`). Vendored Blade Instruments UI
components, styles, utilities, and lint rules retain their
[MIT license](licenses/blade-instruments-ui-MIT.txt), as does the
[shadcn code](licenses/shadcn-MIT.txt) they incorporate. Dependencies retain
their own licenses.
