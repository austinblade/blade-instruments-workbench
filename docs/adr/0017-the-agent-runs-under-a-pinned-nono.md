---
status: accepted
date: 2026-12-28
---

# The Agent runs under a pinned nono, and its starter names what it needs

ADR 0008 made the Process Runner the one seam a sandbox wraps. This is how
`adapters/processes-nono` fills it. We build it before remote Hosts
(docs/plan.md), because a Host reached from elsewhere must not run an Agent
that can read and change everything its person can.

## Decisions

- **nono is pinned, like pi.** v0.84.0, checked against its release's
  `SHA256SUMS.txt`, for `aarch64-apple-darwin`,
  `x86_64-unknown-linux-gnu` and `aarch64-unknown-linux-gnu`. From source,
  `pnpm nono` fetches it outside the repo's tracked files. Desktop ships it
  in the app's resources, `Resources/nono/`, and tells its Host so through
  `WORKBENCH_NONO`. nono is Apache-2.0 and its release archives carry no
  licence, so its LICENSE is fetched from the pinned tag, checksum-pinned
  too, and ships beside it. Packaging fails rather than ship an app
  without nono. In the app the Agent's node is Electron's own binary,
  which runs under nono as node does. The Host is told the binary's absolute path, and never looks nono up on
  `PATH`.
- **`WORKBENCH_SANDBOX` chooses: `auto`, `nono` or `none`.** `auto`, the
  default, sandboxes when nono can run here and otherwise runs unsandboxed.
  `nono` requires it: an Agent that can't be sandboxed doesn't start. A
  remote Host will require it. The Host decides once, at start, and every
  Session says whether its Agent is sandboxed.
- **Only the Agent is sandboxed, with everything it runs.** That is the
  `agent` Purpose: pi's RPC child, and so pi's tools and their commands.
  Terminals (the person's own shell), the Host's git and signing in keep
  the Policy "none". Signing in gets its own Purpose, `sign-in`, because
  it needs a browser and the person's credentials and is not the Agent.
  Terminals stay out partly because nono opens its own PTY inside one and
  claims a detach chord (`Ctrl-] d`) that can't be turned off.
- **A start names its Runtime Paths.** `ProcessStart` gains
  `needs: { read, write }`: absolute paths the process needs to run at all,
  whatever the Policy. For pi, `adapters/pi` names node, the pinned pi
  package, its extensions, the Skills, `claude`, and its agent and session
  folders. The runner never infers them from the command, which would put
  pi's knowledge outside `adapters/pi` (adr/0004). A runner without a
  sandbox ignores them.
- **One Sandbox Policy for the Agent, "Project".** Rendered into one
  profile per start, with the `default` groups that read under `$HOME`
  excluded:
  - read and write the Session's folder (`--workdir <p> --allow-cwd`);
  - in a linked Worktree, read and write its repository's git common
    folder, so the Agent can commit;
  - in either, read but not write the repository's `config` and `hooks`,
    because the Host's and the person's own git run them unsandboxed. On
    macOS that is a Seatbelt rule (`unsafe_macos_seatbelt_rules`, since
    nono's `deny` would stop reads too). Landlock can't deny inside a
    folder it allows, and nono refuses to try, so on Linux the runner
    grants the git common folder entry by entry instead; in a
    repository's own folder that can't be done without stopping the Agent
    making files there, so there the Policy doesn't promise it;
  - read each `AGENTS.md` and `CLAUDE.md` above the Session's folder, so
    the Agent's instructions don't change under the sandbox;
  - read `/etc` on Linux, as on macOS: nono's Linux group grants only some
    of it, and git fails when `/etc/gitconfig` is there and unreadable;
  - read each folder on the start's `PATH`, so the Agent's commands
    (git, pnpm) still run. Their caches outside the Project are not
    writable yet: that waits for per-Project grants;
  - nothing from nono's `default` groups that reads under `$HOME`
    (`user_tools`), or that writes the system's temp folders
    (`system_write_*`): `TMPDIR` is the start's own. On macOS
    `system_read_macos` goes too, since it reads all of `/var`, `/private`
    and `/tmp`, where every program's temp files are: the profile lists
    the system folders programs need instead. The `dangerous_commands`
    groups go, since they only stop nono starting `rm` and the like;
  - read and write its tools' caches, each by name: pnpm's store and
    cache, npm's cache and corepack's, where they are. Never a whole
    cache folder: `~/.cache` and `~/Library/Caches` hold other programs'
    too. These caches are shared with the person's other Projects and
    with what they run unsandboxed, so a poisoned package there is a way
    out of the sandbox; per-Project grants can keep them apart later.
    On Linux, where pnpm hard-links its store into `node_modules`, the
    Agent's pnpm copies instead (`npm_config_package_import_method`), so
    changing its Project's packages doesn't change the store. Packages
    installed before, by the person's pnpm, are still linked. `~/.npmrc`
    stays unreadable, since it holds registry tokens: a private registry
    doesn't work for the Agent yet;
  - reach only the sites it names, through nono's proxy
    (`network.allow_domain`, a plain host each, so TLS is tunnelled and
    never intercepted), and nothing else. Those are the hosts of the
    providers the person is signed in to, for their models and for
    refreshing the sign-in, each local model's port (`open_port`), npm's
    registry, and GitHub's hosts. The kernel refuses any other route:
    Seatbelt on macOS, seccomp on Linux. nono hands the child
    `HTTPS_PROXY` and `NODE_USE_ENV_PROXY` itself, after `allow_vars`;
    pi's undici, Node's `fetch` and `https`, curl, git and `claude` all
    use it (spikes/nono-network).
  - look up no names. The proxy resolves them; the child can't. Linux
    already refuses it UDP. On macOS nono leaves the `mDNSResponder`
    socket open and its CLI can't close it, so two more Seatbelt rules
    deny it. `localhost` still resolves, from `/etc/hosts`: grants name
    real paths, so one more rule lets the child read the metadata of the
    links `/etc`, `/tmp` and `/var` it follows to `/private`.
- **The Agent Runtime names the sites its Agent reaches.** Only
  `adapters/pi` knows pi's providers, so the port gains a way to ask
  which hosts the signed-in providers and the local model need. The Host
  adds them to the Policy with npm's and GitHub's, lists it with the
  Session and gives nono the same, fixed when the Agent starts. When the
  person signs in to another provider, a Session's Agent restarts before
  its next Prompt, so it reaches that provider too; a Run already going
  is never cut short for it.
- **The environment is still the starter's allowlist.** The profile's
  `environment.allow_vars` is exactly the start's env keys, `PATH` with
  them (nono passes nothing it isn't allowed); a start's own `XDG_*` go back through
  `set_vars`, since nono's are its State Dir's. nono adds
  `NONO_CAP_FILE`, `BROWSER` and `__CF_USER_TEXT_ENCODING`, and strips
  `NODE_OPTIONS`.
- **nono's state, and each start's `TMPDIR`, live in the State Dir**:
  `<stateDir>/nono/` through `XDG_*` on nono's own environment, with
  `NONO_NO_UPDATE_CHECK=1` and `NONO_NO_PACK_UPDATE_HINTS=1`, and
  `<stateDir>/nono/tmp/<start>/`, removed when the start ends.
- **Stopping never SIGKILLs nono.** The runner closes stdin, waits, then
  sends nono SIGTERM, which it forwards. A child that outlives that is
  reported, not killed. On start, the Host sweeps nono sessions still
  marked running and the `TMPDIR`s they left.
- **The Host lists each Session's sandbox.** `contexts/sandbox` renders
  the Policy for a Session's folder, its repository and the instructions
  above it. The Host lists it with the Session (`SessionSummary.sandbox`),
  and the runner enforces the same Policy, so what the Sandbox View shows
  is what nono is given. A Host that requires the sandbox and can't run
  it refuses to open a Session.
- **Whether nono can run is tried, not guessed.** At start the Host runs
  `true` under nono with an empty Policy; `auto` sandboxes only if that
  worked, and the reason it didn't is what an unsandboxed Session says.
- **The Host runs one Process Runner.** The Agent Runtime, git, Project
  files and Terminals all get the same instance, so the sweep and the
  State Dir are shared.

## Consequences

- A sandboxed Agent can't read `~/.ssh`, `~/.zshrc` or other Projects, and
  can't reach a Project's `.env` outside its Worktree. What it couldn't
  before, a person may now need to grant: that waits for per-Project
  Policies and Approvals.
- Landlock can't deny inside a folder it allows. If nono can't keep the
  Agent from writing `config` and `hooks` on Linux, the runner grants the
  git common folder's other entries one by one instead. The adapter's tests
  settle which.
- An Agent on Linux needs kernel 5.13 or later, and 6.2 for full file
  control. Below that, `auto` runs it unsandboxed and `nono` refuses.

- The Agent's commands that write outside the Project and its tools'
  caches fail until per-Project grants, and `git push` over ssh can't
  reach `~/.ssh` or the agent's socket.
- Narrowing limits where the Agent's data can go, not whether: npm and
  GitHub take uploads, and the providers take whatever is in a Prompt.
  Per-Project Policies, and Approvals, can narrow further.
- A command that doesn't use the proxy reaches nothing: `git` over ssh
  (already without its keys), and tools that open their own sockets.
- nono doesn't check its token for a plain tunnel (its docs say it
  does), so another program on the machine could use the proxy, but
  only to reach the same sites.
- pnpm 12 keeps its store's lock in `/tmp/pnpm-store-operation-locks-<uid>`
  whatever `TMPDIR` says, so its installs fail under the sandbox; pnpm 10
  works. Granting that folder waits for one proven on macOS too.

## Not now

Policies chosen per Project, so a Project can reach more sites or
fewer, Approvals and Audit Trails (adr/0008). Private registries and
GitHub Enterprise hosts wait for per-Project Policies.
