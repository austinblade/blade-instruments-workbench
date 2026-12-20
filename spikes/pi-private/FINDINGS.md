# Spike: pi, pinned and private, over RPC

Throwaway. Phase 0 of `docs/plan.md`, against adr/0003 and adr/0004.

```sh
cd spikes/pi-private
pnpm install --ignore-workspace       # @earendil-works/pi-coding-agent@1.8.0, exact
node run.mjs [--private-home] [--keep] # Q1, Q3, Q4 → JSON report, log in .state/last-report*.json
node signin.mjs [--keep]              # Q2 → JSON report
```

- `run.mjs` is the host. It spawns `process.execPath` with the package's
  `./rpc-entry` export, resolved through the package's `exports`, so it never
  uses a bin on `PATH`. The agent dir is a fresh `mkdtemp` under `.state/`. The
  session dir lives inside it. The Session's cwd is a temp dir outside `$HOME`.
  The env is an allowlist: `PATH`, `HOME`, `PI_CODING_AGENT_DIR`,
  `PI_CODING_AGENT_SESSION_DIR` and `PI_OFFLINE=1`. Flags: `--agent-dir`,
  `--session-dir`, `--no-context-files`, `--no-approve`, `--offline`, and
  `-e` for each extension. stdout is split on LF only, with a trailing CR
  stripped and no `readline`.
- `ext/workbench-tools.ts` stands in for the adapter-supplied extension. It
  registers the `aside_open` tool and the `/workbench-tools` and
  `/workbench-ping` commands.
- `ext/scripted-provider.ts` is spike-only. It is an offline fake model
  (`spike/scripted`) that calls `aside_open` once and then answers. It lets the
  spike watch a real tool call with no network and no credentials.
- `trace-fs.mjs` is spike-only instrumentation, loaded with
  `node --import`. It logs every `fs` call the child makes under `$HOME` but
  outside the spike dir and the agent dir. mtimes only show that ~/.pi was not
  *written*. I checked that APFS here does not update atime on a read, so atime
  proves nothing. The trace shows what was *read*.
- `signin.mjs` covers Q2. It runs a sign-in through pi's SDK in an
  "auth runner" child and answers the runner's prompt with a **fake** key.

Note: this worktree is under `~/.pi/.state/threads/…` (that's where the
harness puts worktrees). So `.state/` is physically under `~/.pi`, and the
trace shows `lstat` of `~/.pi`, `~/.pi/.state`, … while Node resolves our own
paths. Nothing under `~/.pi/agent` was touched. In the Host, the State Dir
will not be under `~/.pi`.

---

## 1. Does `pi --mode rpc` start on a private agent dir and answer? Yes.

Evidence (`node run.mjs`):

- `get_state` answered **~200–290 ms** after spawn. Its `sessionFile` is
  `spikes/pi-private/.state/agent-*/sessions/<ts>_<uuid>.jsonl`.
- `get_commands` returned `extension:workbench-ping`,
  `extension:workbench-tools`, `extension:llama` and `extension:mcp`
  (built-ins), plus `skill:find-skills` (see the HOME leak below). None of the
  packages or extensions from the owner's global settings appear.
- `get_available_models` returned only `spike/scripted`. The global
  `auth.json` credentials are invisible.
- The private agent dir afterwards held `auth.json` (`{}`),
  `models-store.json` (`{}`) and `sessions/<one file>.jsonl`.
- ~/.pi, compared by stat only:
  `settings.json`, `auth.json`, `models.json` and `sessions/` had the same
  mtime, atime and size before and after, and `sessions/` held 152 entries
  before and after. `report.globalPi.unchanged === true` on every run.
- fs trace with the inherited HOME: **no access at all under
  `~/.pi/agent`**. Two things outside our dirs *were* read:
  - `~/.agents/skills/**` was listed, and `find-skills/SKILL.md` was read.
    This is pi's user-scope skill discovery, and it is keyed on `HOME`, not on
    the agent dir. That is why `skill:find-skills` shows in `get_commands`.
  - `access ~/.config/gcloud/application_default_credentials.json`: an
    ambient-credential probe (Vertex).
- fs trace with `--private-home` (HOME = a temp dir in `.state/`): **zero
  accesses** outside our dirs, and `find-skills` is gone from `get_commands`.
  Everything else was identical.
- A Unicode line separator survived the framing: `/workbench-ping
  hello world` came back intact in the `notify` record. Node's
  `JSON.stringify` does not escape U+2028 (I checked), so the raw character
  almost certainly crossed stdout, and `readline` would have split that
  record there.

Confidence: **high** that pi uses the agent dir we give it and never touches
`~/.pi/agent`. **High** that `HOME` still leaks user-scope resources
(`~/.agents/skills`) and ambient cloud credentials.

## 2. How does a user sign in with a private agent dir?

**RPC has no sign-in.** There is no login, logout or API-key command in
`rpc-types.d.ts` or `rpc-commands.md` (I checked the full command list).
`/login` is a TUI builtin. Extensions get `ctx.modelRegistry`, a facade with
no `login`.

**The SDK has it.** We would call
`ModelRuntime.create({ authPath, modelsPath })` and then
`runtime.login(providerId, "api_key" | "oauth", interaction, { agentName, getDeviceId })`
(`dist/core/model-runtime.d.ts`). The `interaction` argument is UI-neutral
(`pi-ai/dist/auth/types.d.ts`):

```ts
interface AuthInteraction {
  signal?: AbortSignal;
  prompt(p: AuthPrompt): Promise<string>; // text | secret | select(options) | manual_code
  notify(e: AuthEvent): void;             // info | auth_url | device_code{userCode, verificationUri} | progress
}
```

That maps straight onto Workbench dialogs. Next to `login`:
`runtime.getProviders()` gives each provider with its `auth.apiKey`
(`name`, interactive or not) and `auth.oauth` (`name`, `loginLabel`,
`isSubscription`). That list is enough to build the sign-in page. The runtime
also has `logout(id)`, `listCredentials()` (non-secret),
`getProviderAuthStatus(id)` (returns `{configured, source}`) and
`settleCredentialWrites()` (call it before exit).

Evidence (`node signin.mjs`, fake key `sk-ant-spike-FAKE-not-a-real-key`):

- The runner child ran `ModelRuntime.create` on the private paths. It listed
  **43 providers**. Some examples: `anthropic` (API key, plus OAuth "Claude
  Pro/Max", subscription), `openai` (API key, plus OAuth "Sign in with
  ChatGPT"), `openai-codex` (OAuth only) and `github-copilot` (token, plus
  OAuth).
- `login("anthropic", "api_key", interaction)` sent one
  `{type:"auth_prompt", prompt:{type:"secret", message:"Enter Anthropic API key"}}`
  over the runner's stdout. The host answered on stdin and got back
  `{configured:true, source:"stored"}`.
- The private `auth.json` now has `{"anthropic": {type:"api_key"}}`.
- The pinned CLI agrees: running `node cli.js --agent-dir <private> auth check --provider anthropic --json --no-refresh`
  returned `{"status":"ready","provider":"anthropic","authType":"api_key"}`
  with exit code 0. That is a usable *status* probe.
- A **new** RPC child on the same agent dir lists 16 `anthropic` models and
  defaults to `anthropic/claude-opus-5-5`.
- An RPC child that was **already running** during sign-in did *not* see the
  credential. `get_available_models` stayed `[]`, and `set_model anthropic/…`
  returned `Model not found`. RPC has no command to refresh models or auth.
  So after sign-in, the adapter has to restart idle Session children, or at
  least start new ones on the new credential.
- Trace: the runner touched nothing under ~/.pi.

Other routes I rejected:

- `pi auth login <provider>`: the docs say it needs an interactive terminal.
  We would have to drive it with a pty and screen-scrape it.
- Provider env vars (`ANTHROPIC_API_KEY`, …) passed through the allowlist:
  this works, but the Host would then hold the secret, and it covers no OAuth
  or subscription flow.
- Importing `ModelRuntime` in an extension inside the session child would
  give that child a second runtime on the same `auth.json`. I judged it
  worse than a runner.

pi's doc on OAuth refresh says `Models` refreshes under a store lock, so
several Session children can safely share one `auth.json`. I did not test
this.

Confidence: **high** for the API and the api-key path. **Medium** for OAuth:
the interaction types are clear from the code, but I ran no real OAuth flow
(by design).

## 3. Workbench tools from an adapter-supplied extension

**Registration: yes.** `-e ext/workbench-tools.ts` loads the `.ts` file
directly. pi maps the `@earendil-works/pi-coding-agent` and `typebox` imports
to its own copies.

- RPC has no command that lists tools: `get_state` doesn't, and
  `get_commands` lists commands only. I proved registration with no model in
  two ways. In both, the extension reports `pi.getActiveTools()` over the
  stream:
  - at startup, unprompted, from `session_start`:
    `extension_ui_request notify "workbench:tools [\"read\",\"bash\",\"edit\",\"write\",\"aside_open\"]"`;
  - on demand, through `prompt "/workbench-tools"`, which got
    `disposition:"handled"` and the same notify.
- At the first turn, the `system` message's `toolsAdded` is
  `[read, bash, edit, write, aside_open]`.

**A tool call on the stream** (scripted model, `set_model spike/scripted`,
`prompt`). Abridged, in order:

```
response prompt {disposition:"started"} · agent_start · turn_start
message_start/end role=system · message_start/end role=user · message_start/end role=assistant
tool_execution_start  {toolCallId:"call_1", toolName:"aside_open", args:{title:"Spike"}}
extension_ui_request  notify   "workbench:aside_open {...}"
extension_ui_request  setStatus "aside: Spike"
extension_ui_request  select   {id:<uuid>, title:"Where should the aside open?", options:["left","right"]}
   (host → stdin: {type:"extension_ui_response", id:<uuid>, value:"right"})
tool_execution_update {partialResult:{content:[…"opening…"], details:{phase:"opening"}}}
tool_execution_end    {result:{content:[…], details:{aside:{title:"Spike", side:"right"}}}, isError:false, durationMs:1}
message_start/end role=toolResult {toolCallId, toolName, content, details, isError}
turn_end · turn_start · message_* role=assistant · turn_end · agent_end · agent_settled
```

**Talking back without env vars, HTTP or files: yes. There are four channels,
all observed:**

| Extension call | On the RPC stream | Notes |
|---|---|---|
| tool `execute` return / `onUpdate` | `tool_execution_end.result.details` / `tool_execution_update.partialResult.details` | Structured JSON. **The natural channel for tool results.** |
| `ctx.ui.notify / setStatus / setWidget / setTitle` | `extension_ui_request` (fire-and-forget) | Strings only (`setWidget` takes `string[]`). Usable for a tagged-JSON envelope, as the spike does. Works with no model and from `session_start`. |
| `ctx.ui.select / confirm / input / editor` | `extension_ui_request` + host's `extension_ui_response` | A real **request/response from the extension to the host**. The tool blocks until the host answers. |
| `pi.sendMessage({customType, details, display:false})` | `message_start/end role:"custom"` with `customType` and `details` | Structured JSON, but **it enters the LLM context** and is persisted. |
| `pi.appendEntry(type, data)` | `entry_appended {entry:{type:"custom", customType, data}}` | Structured JSON, persisted, **not** in the LLM context. The best fit for "extension → host" events outside a tool call. |

`pi.events` (EventBus) is in-process only. It never reaches stdout.

Confidence: **high**. Everything above was observed, except that the model
was a scripted fake: real providers emit the same `tool_execution_*` events,
because the agent loop emits them, not the provider.

## 4. Does closing stdin end the process cleanly? Yes.

- When idle, `stdin.end()` gave **exit code 0 in 4–9 ms**, with nothing on
  stderr.
- In the middle of a run, with the tool blocked on an unanswered `select`
  dialog, `stdin.end()` gave **exit code 0 in ~4 ms**. The pending dialog was
  abandoned, not awaited. So the docs' "waits for pending work" does not cover
  a dialog the host never answers. That is fine for shutdown, but the
  adapter must not count on a pending dialog keeping the process alive.

Confidence: **high**.

---

## Implications for adr/0004

The ADR holds. I'd make these changes:

1. **Private agent dir: confirmed. Add "and HOME is not private".** pi's
   user-scope discovery outside the agent dir (`~/.agents/skills`) and the
   ambient-credential probes (`~/.config/gcloud/…`, and presumably AWS
   profiles) follow `HOME`. Decide one of:
   - (a) give pi a private `HOME` as well. That is the cleanest isolation,
     with zero foreign reads in the trace. But the agent's `bash` tool then
     loses the user's git identity, ssh keys and `gh` auth, which a coding
     agent needs;
   - (b) keep the real `HOME`, pass `--no-skills` (and `-ne` if the
     built-ins aren't wanted), and have the adapter add back explicitly the
     resources it wants (`--skill`, `-e`).
   I recommend (b). Write it into the ADR as "the adapter passes every
   resource explicitly; pi's own discovery is switched off".
2. **Sign-in is the one place the adapter uses pi's SDK rather than RPC,**
   because RPC has no login. Add a decision: *sign-in runs in a short-lived
   auth-runner child (through the Process Runner). The runner calls
   `ModelRuntime.login()` against the private `auth.json`, and its
   `prompt`/`notify` callbacks are bridged over the runner's stdio to the
   Workbench.* It is still a child, still pinned and still private. "Only
   `adapters/pi` knows pi" is unaffected. Status can come from the runner
   (`getProviderAuthStatus`, `listCredentials`) or from
   `cli.js auth check --json`.
3. **After sign-in, sessions must be restarted.** A running `--mode rpc`
   child does not pick up a new credential. Add this under Consequences: a
   sign-in (or sign-out) restarts idle Session children, or leaves them to
   pick it up on their next start.
4. **Spawn via `./rpc-entry`.** The package exports
   `@earendil-works/pi-coding-agent/rpc-entry`, which prepends `--mode rpc`.
   It resolves through `exports`, so the adapter doesn't need a path into
   `dist/`. Worth naming as *the* entry point.
5. **"Talk back only over the RPC stream": confirmed.** Name the channels in
   the ADR: tool results (`details`) for tool calls, `appendEntry` →
   `entry_appended` for events outside a tool call, `ctx.ui` dialogs for
   questions to the host. Avoid `sendMessage` for host-only data, because it
   enters the LLM context. There is no RPC command that lists tools, so if
   the Workbench needs the tool list, the extension reports it (e.g. an
   `appendEntry` at `session_start`).
6. Set `PI_OFFLINE=1` / `--offline`. Startup then makes no network calls to
   `pi.dev`, and none of the runs above needed the network.

## Open / not done

- No real OAuth or provider call was made, by design.
- I did not test several children sharing one `auth.json` during an OAuth
  refresh; I only read the docs and code comments.
- `pnpm install` reported `Ignored build scripts: protobufjs`. Nothing in
  this spike needed it.
