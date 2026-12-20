# Spike: pinned `pi --mode rpc` under nono

Throwaway. Answers ADR 0008's open question ("does `pi --mode rpc` under
`nono run` keep its stdio framing intact?") and the Phase 0 nono spike in
`docs/plan.md`.

**Short answer: yes.** JSONL framing survives byte-for-byte in both `nono run`
and `nono wrap`. nono doesn't relay stdio: the child inherits the caller's file
descriptors, and every nono message goes to stderr. The sandbox works. The
agent dir and the project are writable, and `$HOME` is closed. The audit trail
is real but thin on macOS. Approvals exist as an HTTP webhook, and it can run
over a Unix socket. On macOS, though, approvals can't cover file access.

## Setup

| | |
|---|---|
| nono | **v0.84.0** (`nono-v0.84.0-aarch64-apple-darwin.tar.gz`, released 2026-12-16), from `github.com/nolabs-ai/nono/releases`. Its checksum matched `SHA256SUMS.txt` (`7979b3ee…5527a  OK`). It sits in `bin/x/nono`, and the docs were read from a shallow clone of tag `v0.84.0` in `bin/src`. Nothing was installed globally. |
| pi | `@earendil-works/pi-coding-agent@1.8.0` (exact), installed with `pnpm install --ignore-workspace` here. It runs as `<realpath node> <pkg>/dist/bundle/cli.js --mode rpc --no-session`. |
| node | v26.14.0 (fnm), macOS arm64 |
| pi env | `PI_CODING_AGENT_DIR=.state/run-*/agent`, `PI_OFFLINE=1`, plus `PATH HOME TMPDIR LANG`. That's all: `drive.mjs` builds the env from an allowlist. |
| nono state | `XDG_CONFIG_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME` and `XDG_DATA_HOME` all point into `.state/xdg/` (see `env.sh`). Also set: `NONO_NO_UPDATE_CHECK=1`, `NONO_NO_PACK_UPDATE_HINTS=1`. |

Reproduce:

```sh
cd spikes/nono
# fetch nono into bin/x (see above), then:
pnpm install --ignore-workspace
node drive.mjs run            # supervised, with nono's banner (stderr)
node drive.mjs run --silent
node drive.mjs wrap           # direct mode
node drive.mjs probe run      # plain `node -e` fs probes under the same profile
node drive.mjs run --sigterm --keep-open
node kill-supervisor.mjs run  # SIGKILL the supervisor; is the child orphaned?
node drive.mjs run --nono=--diagnostics-json --nono=--audit-integrity
source env.sh && $NONO audit list && $NONO audit show <id> --json
```

Where nono writes: everything landed in `.state/xdg/` except the `$TMPDIR`
case below. No `~/.config/nono`, `~/.local/state/nono`, `~/.nono`,
`~/Library/{Application Support,Caches,Preferences}/nono` was created. Each was
checked before and after.

- **`XDG_CONFIG_HOME` and `XDG_STATE_HOME` are enough to relocate nono.**
  - There is no `NONO_HOME`.
  - Config, packs and profiles live under `$XDG_CONFIG_HOME/nono`.
  - Audit, sessions and rollbacks live under `$XDG_STATE_HOME/nono`.
- **Per-session scratch goes in `$TMPDIR`.** That's a `.nono-<id>.json`
  (`NONO_CAP_FILE`), a `nono-shim-*/` (its `open` and `BROWSER` shims) and a
  `nono-url-sock-*/`.
  - A clean exit or SIGTERM removes them.
  - A **SIGKILLed supervisor leaves them behind**: 3 entries per session.
- **It phones home unless told not to.** The first invocations wrote
  `state/nono/update-check.json`, which holds a client `uuid` and the latest
  version from an update service. `NONO_NO_UPDATE_CHECK=1` turns that off.

---

## 1. A custom profile, and the registry pi profile

**Answer.** `profiles/pi-rpc.template.jsonc` grants:

- read on the node installation and on the spike's `node_modules` (the pinned
  pi and its deps, by realpath);
- read+write on the agent dir;
- read+write on the project, which is the workdir (`--workdir <project>
  --allow-cwd`);
- hard network block;
- an `environment.allow_vars` allowlist.

It also excludes the default groups `user_tools` and `homebrew_macos`, which
would grant reads under `~/.local` and `/opt/homebrew`.

It's a *template*. nono only expands `$HOME`, `$WORKDIR`, `$TMPDIR`, `$XDG_*`,
`$NONO_CONFIG` and `$NONO_PACKAGES` in a profile, so node's path, pi's path and
the agent dir can't be named any other way. `drive.mjs` renders the template
per run into `.state/run-*/profile.jsonc`, and `nono profile validate` accepts
the result.

**Registry profile.** `nono search pi` lists:

- `nolabs-ai/pi` ("Official Pi coding agent Package");
- `always-further/pi`, the old namespace;
- `nolabs-ai/omp`.

I pulled `nolabs-ai/pi` 0.2.2 with `--fetch-only` and `HOME` redirected,
because the pack's **wiring would edit `$HOME/.pi/agent/settings.json`**. Its
`package.json` has `{"type": "json_array_append", "file":
"$HOME/.pi/agent/settings.json", "path": "packages", ...}`, which installs a
`nono-sandbox.ts` pi extension and a skill. With `XDG_CONFIG_HOME` set, the
pull wrote only into `.state/xdg/config/nono/packages/`.

Its profile (`profiles/pi.json`):

- extends `default`;
- adds the node, rust, python and nix runtimes, user caches, git config and
  `unlink_protection` groups;
- grants **`$HOME/.pi` read+write** and reads `~/.nvm` and `~/.agents/skills`;
- leaves the network open, with credential-proxy routes for
  OpenAI/Anthropic/Gemini/GitHub/GitLab;
- sets `workdir: readwrite`, `open_urls` for the OAuth origins, and
  `allow_launch_services: true`.

Mine keeps its shape and security settings but drops `~/.pi`, the extra
runtimes, the network and the browser launches.

**Evidence** (nono's banner, on stderr):

```
   r+w  …/spikes/nono/.state/run-…-run/agent (dir)
    r   /Users/…/.local/share/fnm/node-versions/v26.14.0/installation (dir)
    r   …/spikes/nono/node_modules (dir)
   r+w  …/spikes/nono/.state/run-…-run/project (dir)
       + 34 system/group paths (-v to show)
   net  outbound blocked
```

**Confidence:** high.

**Gotchas found:**

- **`workdir.access` alone does nothing non-interactively.** nono prints
  `Skipping CWD prompt (non-interactive). Use --allow-cwd…` and the project is
  *not* granted: the first probe got `EPERM` writing to it. You must pass
  `--allow-cwd`, or grant the project path explicitly.
- **nono refuses to grant any directory that contains its own state.**
  `--allow spikes/nono` fails with `nono: initialization failed: Refusing grant
  '…/spikes/nono'` because `.state/xdg/state/nono` is inside it.
- **pi walks up from cwd.** At startup it `stat`s
  `AGENTS.md`/`AGENTS.MD`/`CLAUDE.md` in every ancestor directory, plus
  `~/.agents/skills` and the enclosing repo's `.git`. Under the sandbox each one
  is an `EPERM`, which pi logs to stderr as a `Warning: Could not read …` and
  then carries on.
- **Not every grant is visible in the profile.** The implicit `default` groups
  add read on `/private`, `/var`, `/etc`, `/opt`, `/Applications` and so on,
  and write on `$TMPDIR`, `/private/tmp` and `/var/folders`. They are not
  *home* paths, but the sandbox can read and write more than the profile shows.

## 2. Framing over stdio

**Answer: the framing survives.**

- **stdout carries only pi's JSONL** in `run` (with and without `--silent`)
  and in `wrap`.
- **nono writes everything else to stderr:**
  - the banner and capability table;
  - the "Sandbox denial" footer, which it prints *even on exit 0*;
  - `--diagnostics-json`;
  - the pi warnings.
- **nono never touches the stream.** `lsof` on a `nono run -- /bin/sleep` shows
  the child's fds 0, 1 and 2 are *the same unix sockets* the parent Node
  process gave nono: the supervisor hands its fds down rather than relaying.
  So the stream is pi's bytes and nothing else, and backpressure is direct.
- **nono forks a helper.** In `run` mode it also starts a `log` process (macOS
  `log stream`, which feeds the denial footer). It shares fd 0 but writes into
  a pipe back to nono. That's harmless to EOF semantics, since only write ends
  matter.

**Evidence** (`node drive.mjs run`, LF-only splitting, every line must
`JSON.parse`):

```
get_state -> {"id":"req-1","type":"response","command":"get_state","success":true,"data":{"model":{"id":"unknown",…
get_commands -> true 2 commands
bash "pwd; …" -> exit=0 ".../.state/run-…-run/project\n…/.state/run-…-run/agent\n"
stdout: 20 JSON lines, 0 non-JSON lines, trailing partial=0B
event types: response, bash_execution_update
```

It was the same in `--silent` and in `wrap`: 20 lines, 0 non-JSON. In the
`wrap` lsof the child *is* the nono pid, holding the caller's sockets.

**Confidence:** high, for the commands that need no model. I didn't stream a
`prompt`, because the spike is offline with no provider. Streaming deltas are
the same kind of JSONL on the same fd, so I see no reason they would differ.

## 3. The sandbox enforces the profile

**Answer: yes, through both a direct process and pi's own `bash`.**

`node drive.mjs probe run` runs `node -e` with direct fs calls:

```
read  ~/Documents    DENIED EPERM
read  ~/.ssh         DENIED EPERM
read  ~/.zshrc       DENIED EPERM
read  spike/drive    DENIED EPERM        (outside the grants, inside the repo)
write project        OK wrote
write agent dir      OK wrote
write spike dir      DENIED EPERM
env keys             OK BROWSER,HOME,LANG,NONO_CAP_FILE,PATH,PI_CODING_AGENT_DIR,PI_OFFLINE,TMPDIR,__CF_USER_TEXT_ENCODING
```

`node drive.mjs run` uses pi's RPC `bash` command (no model needed), so it runs
pi → bash → coreutils:

```
bash "ls ~/Documents >/dev/null" -> exit=1 "ls: /Users/…/Documents: Operation not permitted"
bash "ls ~/.ssh >/dev/null"      -> exit=1 "ls: /Users/…/.ssh: Operation not permitted"
bash "cat ~/.zshrc >/dev/null"   -> exit=1 "cat: /Users/…/.zshrc: Operation not permitted"
bash "echo hello > probe-from-pi.txt && cat probe-from-pi.txt" -> exit=0 "hello"
bash "touch …/spikes/nono/.state/outside-from-pi.txt" -> exit=1 "Operation not permitted"
bash "curl -sS -m 3 https://example.com" -> exit=7 "Failed to connect … Couldn't connect to server"
bash "env | cut -d= -f1" -> "_ __CF_USER_TEXT_ENCODING AI_AGENT BROWSER HOME LANG NONO_CAP_FILE PATH PI_CODING_AGENT PI_CODING_AGENT_DIR PI_OFFLINE PI_SKIP_VERSION_CHECK PWD SHLVL TMPDIR"
```

**Confidence:** high.

**Two things to know:**

- **The child's environment isn't exactly the allowlist.** nono adds
  `BROWSER` (its open-URL shim; absent in `wrap`), `NONO_CAP_FILE` and
  `__CF_USER_TEXT_ENCODING`. pi adds `AI_AGENT`, `PI_CODING_AGENT` and
  `PI_SKIP_VERSION_CHECK` for its bash children.
- **The denial report misses subprocesses.** The stderr footer and
  `--diagnostics-json` list denials by the *direct* child only. In the pi run
  they listed pi's `AGENTS.md`/`.git`/`~/.agents/skills` lookups, but **none**
  of the denials hit by `ls`, `cat` or `touch` under pi's bash: a grep of that
  run's stderr for `Documents|.ssh|zshrc|outside-from-pi` found 0 matches. The
  enforcement held, but the report has gaps. I don't know the cause: it may be
  the `log stream` predicate, or Apple platform binaries. **Confidence:**
  medium.

## 4. Audit

**Where it lives.**

- **Location:** `$XDG_STATE_HOME/nono/audit/<session-id>/`, which defaults to
  `~/.local/state/nono/audit/`. Setting `XDG_STATE_HOME` moves it, and that's
  verified: it landed in `.state/xdg/state/nono/audit/`.
- **Files per session:** `session.json`, `audit-events.ndjson` (hash-chained),
  `platform-audit-profile.json` (the profile path) and
  `platform-audit-origin.json`.
- **Across sessions:** `audit/ledger.ndjson` chains every finalized session's
  digest, and `nono audit verify <id>` checks it.
- **Runtime state:** `$XDG_STATE_HOME/nono/sessions/<id>.json` holds the
  name, supervisor and child pids, status, profile and workdir.

**`nono audit list`** groups sessions by project, which here is the run's
workdir:

```
nono 4 command(s)
  <scratch-dir>/project (1 command)
    <session-id>  just now  completed  ~/Library/...
```

**`nono audit show <session-id> --json`**, trimmed and redacted:

```json
{
  "session_id": "<session-id>",
  "started": "<start-time>",
  "ended":   "<end-time>",
  "command": ["…/bin/node", "…/pi-coding-agent/dist/bundle/cli.js", "--mode", "rpc", "--no-session"],
  "executable_identity": { "resolved_path": "…/bin/node", "sha256": "<executable-hash>" },
  "tracked_paths": ["…/project", "…/node-versions/v26.14.0/installation", "…/node_modules", "…/agent"],
  "exit_code": 0,
  "merkle_roots": [],
  "network_events": [],
  "command_policy_events": [],
  "audit_event_count": 2,
  "audit_integrity": { "hash_algorithm": "sha256", "event_count": 2,
                       "chain_head": "<chain-head>", "merkle_root": "<merkle-root>" },
  "snapshots": []
}
```

`audit-events.ndjson` holds `session_started` (with the argv) and
`session_ended` (with the exit code). Each one carries `sequence`,
`prev_chain`, `leaf_hash` and `chain_hash`.

- **With `--audit-integrity`,** `merkle_roots` gains the filesystem-state roots
  of the writable paths, before and after. `nono audit verify` printed
  `VERIFIED … Ledger: verified`.
- **Network events** only appear when nono's proxy is active (`allow_domain`,
  credentials or network approvals). A hard `network.block` is a kernel deny
  and records nothing.
- **Command policy events** need `command_policies` (the "Capability Broker",
  which mediates named commands). I didn't exercise them.
- **On macOS, file denials never reach the audit log.** They only show up in
  the stderr footer and `--diagnostics-json`, and those miss subprocesses (§3).
  So for a pi session, today's audit says *what ran, with what grants, for how
  long, and with what exit code*. It does not say what the agent touched.
- **A SIGKILLed supervisor leaves no audit.** The session never finalizes,
  `session.json` is never written, and `nono audit list` doesn't show the
  session. Its `audit-events.ndjson` holds only `session_started`, and
  `sessions/<id>.json` stays `status: "running"`.

**`run` vs `wrap`.**

| | stdio | audit | proxy/approvals | stdin-close → exit |
|---|---|---|---|---|
| `nono run` | caller's fds inherited; banner/footer on stderr | yes | yes | ~50–265 ms after close |
| `nono wrap` | caller's fds; nono execs away | **none** (no session in `audit list`) | no (rejected) | ~4–7 ms |

The supervisor in `run` doesn't change the framing, but it is the only mode
with audit and approvals. **Confidence:** high.

## 5. Approvals (from the docs; nothing implemented)

Source: `docs/protocols/approval-webhook-v1.md` and
`docs/cli/features/supervisor.mdx` at v0.84.0.

- **Protocol:** "Approval webhook protocol v1". The profile declares backends
  and picks one:

  ```json
  "command_policies": {
    "approval_backends": {
      "dialog": { "type": "webhook", "url": "unix:///abs/state-dir/approval.sock", "timeout_secs": 120 }
    },
    "approval_defaults": { "backend": "dialog" }
  }
  ```

  The same `approval_backends` exists under `network` and `security`.
- **Backend types:** `terminal` (reads `/dev/tty`), `webhook`, and `chain`
  (`all`/`any`).
- **Unsigned webhook:** a blocking `POST` with `Content-Type:
  application/json`, `User-Agent: nono-cli/<v>` and `X-Nono-Timeout-Secs`.
  - The body is `{"backend": "<name>", "request": {...}}`.
  - `request` is tagged by `capability_type`:
    - `capability`: `path`, `access`;
    - `network`: `host`, `port`, `protocol`, `resolved_ips`;
    - `endpoint`: route, upstream, method, path…;
    - `command`: `command`, `args`, `caller`, `intercept_rule`;
    - `unix_socket`.
  - Every request also carries `request_id`, `session_id`, `reason` and
    `child_pid`.
  - The reply is `2xx` with `{"decision": "granted" | "denied" | "timeout",
    "reason"?}`. Session-scoped spellings also exist: `allow_session`,
    `deny_session`.
  - Any error, non-2xx, redirect or timeout counts as **deny**.
- **Unix-socket transport:** `url: "unix:///abs/path.sock"` carries the same
  HTTP/1.1 `POST /` with `Host: localhost`. nono **refuses to launch** if the
  sandbox could write the socket, any parent of it, or a symlink on its path.
- **Signed variant:** submit-then-poll against
  `POST`/`GET /api/v1/approvals[/{id}]`, with `nono-request-v1` ECDSA headers.
  It's for nono's enrolled control plane, so it's irrelevant to us.
- **macOS limit:** file-capability approvals ("capability elevation") are
  **Linux-only**, because they rely on seccomp-notify. On macOS a path outside
  the grants is a plain `EPERM` and nothing asks. What can ask on macOS:
  - network CONNECTs through the proxy (this needs `network.block` false: a
    hard block plus approval backends is rejected as contradictory);
  - credential-route endpoints;
  - mediated commands (`command_policies`).

**Confidence:** high that this is what the docs say. None of it has been
exercised.

## 6. Shutdown

**Answer: closing stdin shuts everything down cleanly. A killed supervisor
orphans the child.**

| ending | result |
|---|---|
| close stdin, `run` | pi exits 0, nono exits **0** 48–265 ms later, no process left, audit `completed` |
| close stdin, `wrap` | exit 0 in 4–7 ms |
| SIGTERM to nono, `run` | forwarded; exit **143** about 50 ms later; nothing left; `$TMPDIR` cleaned |
| SIGTERM, `wrap` | exit 143 in about 7 ms (that's pi itself) |
| **SIGKILL to nono, `run`** | **the sandboxed child is orphaned** (`ppid now: 1`). It keeps running, still sandboxed, until its stdin closes; then it exits. No audit `session_ended`, and `$TMPDIR` debris is left. (`kill-supervisor.mjs` keeps its own FIFO write end so Node can't mask this.) |
| SIGKILL, `wrap` | the child *is* the pid, so it's gone |

**Confidence:** high.

---

## Implications for ADR 0008

The ADR holds up: one Process Runner seam, with `adapters/processes-nono`
wrapping the argv, needs no caller changes. These details should go in, or be
decided:

1. **Supervised mode.** Use `nono run --silent` (supervised), not `wrap`,
   since only `run` audits and only `run` can host approvals. The runner should
   read stderr as diagnostics and never parse it as protocol.
   `--diagnostics-json` gives a machine-readable denial list at exit, but it
   misses subprocesses (§3).
2. **Profiles are generated, not static.** nono can't take arbitrary variables,
   so the adapter must render one profile per start: the Project's Sandbox
   Policy plus the agent's runtime paths (node, the pinned pi, the agent dir).
   Pass the project with `--workdir <p> --allow-cwd`. `workdir.access` alone
   doesn't grant anything non-interactively.
3. **Point nono at the State Dir.** Set `XDG_CONFIG_HOME` and `XDG_STATE_HOME`
   (and the cache and data dirs) on nono's own environment to directories under
   the Host's State Dir, and set `NONO_NO_UPDATE_CHECK=1`. Without the last
   one, nono phones an update service with a client uuid. This is still the
   allowlisted-env rule: these are nono's variables, and the profile's
   `environment.allow_vars` keeps them from the child.
4. **"The State Dir sits outside anything a sandbox may write" is enforced by
   nono itself, and more strictly than the ADR says.** nono refuses to grant
   *any ancestor* of its state dir. So no Project may contain the State Dir,
   and the Host's State Dir must not be under a directory users open as a
   Project. The same refusal guards the approval socket, so "a future approval
   socket lives there" works as long as no grant covers it.
5. **Rewrite "Approvals: nono asking the person" per platform.** On macOS
   nono can only ask about network destinations, credential endpoints and
   mediated commands; a file outside the policy is just `EPERM`. File-path
   approvals are Linux-only. The transport for a Workbench dialog is the
   Unix-socket webhook in the State Dir: one HTTP `POST` per question, and the
   reply is the decision.
6. **"Audit Trails: `nono audit show --json` per Session" will look thin on
   macOS.** It shows the command, the executable hash, the grants, the timing,
   the exit code and the hash-chain root. It adds network events only when the
   proxy is on, and command events only with `command_policies`. It has *no*
   file activity. Map a Session to a nono session by
   `sessions/<id>.json.workdir`, or pass `--name <session-id>`. Untested: `nono
   audit list --json` doesn't carry the name, so `--name` may not be enough.
   Better to record the id from `sessions/` at start.
7. **Host crash and Host restart.** If the Host dies, the child's stdin closes
   and pi exits, so we never get a runaway. But if nono's supervisor alone is
   SIGKILLed, pi keeps running, still sandboxed, with no audit end. The runner
   should own stdin's write end and close it, never SIGKILL nono, and on
   restart sweep `sessions/*.json` with `status: "running"`.
8. **The env allowlist reaches the child with additions.** nono adds
   `BROWSER`, `NONO_CAP_FILE` and `__CF_USER_TEXT_ENCODING`. The allowlist rule
   still holds; it just isn't exact.
9. **Sandboxed pi can't see ancestor `AGENTS.md`.** It looks above the
   project, and the sandbox denies those reads. A Sandbox Policy must
   deliberately grant read on those *files* (`read_file`) or accept that
   sandboxed pi doesn't see them. This changes agent behaviour, so it's a
   policy decision, not a bug.
10. **`$TMPDIR` is shared and writable.** The `default` groups grant write on
    `$TMPDIR`, where nono keeps per-session cap files and shims. Consider
    giving each sandboxed start its own `TMPDIR`. I haven't tested whether one
    session can tamper with another's files there.
11. **Don't install registry packs into a person's pi.** The `nolabs-ai/pi`
    pack's wiring writes `$HOME/.pi/agent/settings.json`, which ADR 0004 rules
    out. If we use it at all, use `--fetch-only`, or just borrow its profile's
    shape.

## Not covered

- A real `prompt` with a model; the spike is offline and has no credentials.
- The network proxy, credential injection, `command_policies` and approvals
  were read in the docs, not run.
- Linux. Landlock behaviour, capability elevation and the denial reporting may
  all differ there.
