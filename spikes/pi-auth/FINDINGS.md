# Spike: signing in to a private pi

Throwaway. Follows `spikes/pi-private` and tests the sign-in parts of
adr/0004. pi is `@earendil-works/pi-coding-agent@1.8.0`, exact, installed
here (`pnpm install --ignore-workspace`). Node v26.14.0.

```sh
cd spikes/pi-auth
node q1-login.mjs     # Q1, Q2: api key, browser OAuth, copy-code OAuth, device code, cancel
node q1b-prompts.mjs  # Q1: prompt shapes of multi-field API-key logins
node q3-shared.mjs    # Q3, Q5: 3 rpc children + auth-runner on one agent dir; OAuth refresh race
node q4-list.mjs      # Q4: listing providers; new_session; --no-skills
```

Each script writes its full report to `.state/<name>.json` (gitignored).
The quotes below are taken from those reports.

**Setup, the same for every pi process:**

- A fresh `mkdtemp` under `$TMPDIR` holds `agent/`, `sessions/` and `cwd/`.
  `$TMPDIR` is outside `$HOME`.
- `PI_CODING_AGENT_DIR`, `PI_CODING_AGENT_SESSION_DIR` and `PI_OFFLINE=1` are
  set. The env is an allowlist: `PATH`, `HOME`, the three above, and
  `FAKE_NET_URL`.
- RPC children start from `./rpc-entry` with `--agent-dir`, `--session-dir`,
  `--no-session`, `--no-context-files`, `--no-skills`, `--no-approve` and
  `--offline`.
- Spike-only preloads:
  - `trace-fs.mjs` logs every fs call under `$HOME` that falls outside the
    spike dir and the temp dir.
  - `fake-net.mjs` rewrites `fetch` to pi's hard-coded OAuth hosts onto
    `fake-server.mjs` and refuses every other non-loopback fetch.
- `fake-server.mjs` fakes Anthropic's token endpoint (with rotating refresh
  tokens), GitHub's device flow, Copilot's token and models endpoints, and an
  Anthropic Messages SSE stream that records the credential each request
  carried.

**pi has no base-URL override for OAuth.** The token, device and Copilot
endpoints are constants in `pi-ai/dist/auth/oauth/*.js`. `models.json`
`baseUrl` does override the *model* endpoint, and Q3 uses that. To reach the
fake OAuth endpoints, the spike patched `fetch`. pi also tries to replace
`globalThis.fetch` at startup (`[fake-net] someone tried to replace
globalThis.fetch`), and the shim ignores that, so the network stack is not
quite pi's own.

---

## 1. Auth-runner: can a child drive `login()` for every kind, as JSONL?

**Answer: yes.** The real 1.8.0 API is
`ModelRuntime.create({authPath, modelsPath, modelsStorePath, allowModelNetwork})`,
then `runtime.login(providerId, "api_key" | "oauth", interaction, {agentName, getDeviceId})`
(`dist/core/model-runtime.d.ts`). The `interaction` argument is UI-neutral
(`pi-ai/dist/auth/types.d.ts`):

```ts
interface AuthInteraction { signal?: AbortSignal; prompt(p: AuthPrompt): Promise<string>; notify(e: AuthEvent): void }
type AuthPrompt = { signal?: AbortSignal } & (
  | { type: "text" | "secret" | "manual_code"; message: string; placeholder?: string }
  | { type: "select"; message: string; options: { id: string; label: string; description?: string }[] });  // returns option id
type AuthEvent =
  | { type: "info"; message: string; links?: { url: string; label?: string }[] }
  | { type: "auth_url"; url: string; instructions?: string }
  | { type: "device_code"; userCode: string; verificationUri: string; intervalSeconds?: number; expiresInSeconds?: number;
      openBrowserOnConfirm?: boolean; copyCodeOnConfirm?: boolean }
  | { type: "progress"; message: string };
```

`auth-runner.mjs` bridges this interface to JSONL:

- The host sends `{id,type:"login"|"logout"|"providers"}`,
  `{type:"answer",promptId,value}`, `{type:"cancel_prompt",promptId}` and
  `{type:"cancel",id}`.
- The runner sends `{type:"prompt",id,promptId,prompt}`,
  `{type:"prompt_closed",promptId}` (pi aborted the prompt's own `signal`),
  `{type:"event",id,event}` and `{type:"result",id,ok,data|error}`.
- Success and failure arrive as the `result`. pi has no separate success
  event.

What was observed, with every network step going to the fake unless noted:

| Flow | Steps on the wire | Driven end to end? |
|---|---|---|
| (a) API key, `anthropic` | `prompt secret "Enter Anthropic API key"` → result `{credentialType:"api_key", status:{configured:true, source:"stored"}}` | **Yes**, fully. No network. |
| (b1) Browser OAuth, `anthropic` | `prompt select` (browser / copy_code) → `event auth_url` (claude.ai URL, `redirect_uri=http://localhost:53692/callback`) → `prompt manual_code` ("…or paste the redirect URL") → *"browser" (the spike) GETs the loopback callback with `code`+`state`* → `prompt_closed` → `event progress "Exchanging authorization code for tokens..."` → result `oauth` | **Yes against the fake.** For real, only up to the browser sign-in and the token POST. |
| (b2) Copy-code OAuth, `anthropic` | `select copy_code` → `auth_url` (`redirect_uri=https://platform.claude.com/oauth/code/callback`) → `prompt manual_code "Paste the code…" placeholder "code#state"` → result `oauth` | **Yes against the fake.** For real, only up to pasting a code. |
| (b3) Browser OAuth, no provider | Same as b1 up to the callback, then result `ok:false`, `"Token exchange request failed … fake-net: blocked platform.claude.com"` | Up to the token exchange. |
| (c) Device code, `github-copilot` | `prompt text "GitHub Enterprise URL/domain (blank for github.com)"` → `event device_code {userCode:"FAKE-1234", verificationUri:"https://github.com/login/device", intervalSeconds:1, expiresInSeconds:60}` → (pi polls: `authorization_pending`, then a token) → Copilot token → `/models` → result `oauth` | **Yes against the fake.** For real, only up to the device code. |
| (d) Cancel | `{type:"cancel",id}` after `auth_url` → result `ok:false "Login cancelled"`, and the callback server closes | Yes |
| Multi-field API keys (`q1b`) | `amazon-bedrock`: `select [bearer-token, aws-profile, credential-chain]` → `secret`. `google-vertex`: `select [api-key, adc, service-account]` → `secret`. `cloudflare-ai-gateway`: `secret`, `text` account id, `text` gateway id | Yes. No network. |

Details the UI needs:

- **The browser OAuth flow races two paths.** pi waits for the browser
  callback and for a pasted `manual_code` at the same time. When the callback
  wins, pi aborts the prompt's `signal`. The runner must forward that as
  "close this dialog" (`prompt_closed`).
- **The loopback callback server runs inside the runner,** on
  `127.0.0.1:53692`, or a free port if that one is taken. So the runner must
  stay alive for the whole flow, on the same machine as the browser.
- **The callback page says "Authentication successful" before the token
  exchange.** In b3 the page said success and the login then failed. Trust
  only the runner's `result`.
- **The device flow is silent while it polls.** It emits nothing between
  `device_code` and the result, apart from a possible `progress "Enabling
  models..."`. Any countdown comes from the UI's own `expiresInSeconds`.

**Confidence: high** for the interface and for driving every step. **Medium**
that the real providers behave like the fakes: the fakes copy the response
shapes pi parses, not the real servers' behaviour. Not exercised: the OAuth
flows for `openai`, `openai-codex`, `xai`, `kimi-coding`, `meta`,
`openrouter` and `radius`.

**I made one real network call by mistake.** My first run of b3 loaded
`fake-net.mjs` only when a fake URL was set. So b3 POSTed once to the real
`https://platform.claude.com/v1/oauth/token`, with the fake code
`fake-auth-code`, a throwaway PKCE verifier and pi's public client id. The
answer was `400 invalid_grant`, and nothing was created. The shim now always
loads and blocks, and the b3 result above is from the corrected run.

## 2. Where it writes

**Answer:**

- Credentials go to `$PI_CODING_AGENT_DIR/auth.json`, or the `authPath` passed
  to `ModelRuntime.create`.
- The file holds one JSON object keyed by provider id, pretty-printed.
  Redacted examples:
  - `{"anthropic":{"type":"api_key","key":"<21 chars>"}}`
  - `{"anthropic":{"type":"oauth","refresh":"<…>","access":"<…>","expires":"<timestamp>"}}`
  - `{"github-copilot":{"type":"oauth","refresh":…,"access":…,"expires":…,"availableModelIds":["gpt-4o"],"availableClassifierModelIds":[]}}`
  - An API key can carry an `env` map, for Cloudflare and others.
- The file mode is **0600**, but only on creation (`AUTH_FILE_WRITE_OPTIONS`):
  "applies only on creation so administrator-managed modes … remain intact".
  pi creates the agent dir as 0700 only if pi is the one that creates it. The
  spike made the dir itself and got 0755.
- Writes are **locked but not atomic.** Every mutation is
  `FileAuthStorageBackend.withLockAsync`, which takes a `proper-lockfile`
  lock on `auth.json` (an `auth.json.lock` directory, stale after 30 s,
  retried with backoff for up to 30 s). Under the lock it re-reads the file,
  merges the change and calls `writeFileSync(authPath, …)` **in place**.
  There is no temp file and no rename.
- `models-store.json` and `models-store.json.lock` sit beside it.

Evidence:

- `q1-login.json` shows `authJsonMode: "600"` in every scenario.
- `fs.watch` on the agent dir saw `auth.json`, `auth.json.lock`,
  `models-store.json` and `models-store.json.lock`.
- The source is `dist/core/auth-storage.js` (`withLock`, `withLockAsync`,
  `acquireLockAsync`).

**Confidence: high** for location, format, mode and locking. The
non-atomic write comes from reading the source. I did not kill a process
mid-write.

## 3. Shared auth.json: 3 RPC children plus a runner

**Answer:** a running child does **not** re-list models, but it **does**
re-read credentials on every request. So:

- A **new** provider signed in after the child started is invisible.
  `get_available_models` stays `[]`, and `set_model` fails with
  `Model not found`. The availability snapshot is computed at startup, and
  RPC has no refresh command.
- **No restart is needed to fix that.**
  - An adapter-supplied extension command that calls
    `ctx.modelRegistry.refresh({allowNetwork:false})` updates the snapshot in
    place, and the child can then use the provider.
  - RPC `new_session` also rebuilds the snapshot. But it starts a new
    session, so it is no use for an open Session.
- A **changed** credential for an already-selected provider is used
  immediately. `AuthStorage.readLatestData` compares a file revision
  (`dev:ino:size:mtimeNs:ctimeNs`) on every read and reloads when it
  differs. Covered: a new API key (B) and an OAuth token refreshed by
  another process (D).
- **Concurrent OAuth refresh is safe.** It runs inside `credentials.modify`,
  which holds the file lock, and pi re-checks expiry *under the lock*
  (`refreshStoredOAuthCredential` in `pi-ai/dist/auth/resolve.js`). So the
  first process refreshes and the others wait, re-read, find a fresh token
  and skip their own refresh. Once a refresh has started it ignores the
  caller's abort, so a rotated refresh token is not lost.

Evidence (`q3-shared.json`; the fake model endpoint records each request's
key):

```
A c1 (plain RPC)        after runner login: available []  set_model → "Model not found: anthropic/claude-sonnet-4-5"
A c2 /workbench-reload-auth  → notify {"availableProviders":["anthropic"]}; 16 anthropic models;
                         set_model ok; prompt → stopReason "stop"; provider saw "sk-ant-FAKE-KEY-ONE"
A c3 new_session         → available ["anthropic"]      (q4 repeats it: [] → write auth.json → [] → new_session → ["anthropic"])
B runner logs in KEY-TWO, c2 prompts with no reload → provider saw "sk-ant-FAKE-KEY-TWO"
D auth.json: anthropic oauth, expired 60 s ago, refresh "fake-refresh-0"; 3 children prompt at once
   token endpoint calls: [{refreshToken:"fake-refresh-0", result:"rotated -> fake-refresh-1", msAfterStart:18}]   ← exactly one
   provider saw: ["fake-access-1-refreshed" ×3]; auth.json after: refresh "fake-refresh-1", expires in 55 min
E same, but the refresh token is already revoked:
   token endpoint calls: 3, serialized (16 ms, 576 ms, 1546 ms), each invalid_grant
   each child: stopReason "error", "OAuth refresh failed for anthropic: … invalid_grant …"
   auth.json after: unchanged (the dead credential stays)
```

The fake endpoint *revokes* a refresh token once it is used and takes 400 ms
to answer, so an unlocked double refresh would have shown up in D as a second
call ending in `invalid_grant`. There was no second call.

**Confidence: high.** One caveat for E: a dead credential is not removed, so
every Session retries the refresh, one after another, on every request. The
error text holds a stack trace, so the adapter should map
`OAuth refresh failed` to "sign in again" and not show the raw message.

## 4. Listing providers

**Answer:**

- **43 providers** (`runtime.getProviders()`).
- **1 OAuth-only:** `openai-codex`.
- **8 with both:** `anthropic`, `github-copilot`, `kimi-coding`, `meta`,
  `openai`, `openrouter`, `radius`, `xai`.
- **34 API-key only:** `amazon-bedrock`, `azure`, `google`, `google-vertex`,
  `groq`, `mistral`, `deepseek`, `cerebras`, `together`, `xiaomi*`, `zai*`,
  `qwen-*` and others. The full list is in `q4-list.json`.
- No provider is ambient-only: every `apiKey` has an interactive `login`.

Per provider, the listing has:

- `p.auth.apiKey?.name` and `p.auth.oauth?.{name, loginLabel, isSubscription}`.
- `runtime.getProviderAuthStatus(id)`, which is `{configured:false}` or
  `{configured:true, source:"stored"}`. The source can also name an env var
  or a file.
- `runtime.listCredentials()`, which is `[{providerId, type}]`.

None of these return a secret. The spike seeded `FAKE` values and counted
how often `FAKE` appeared in the listing output: 0 times.

**Cost:** a child that imports the SDK and calls `ModelRuntime.create` is
ready in **~345 ms warm (~600 ms cold)**. The listing takes about 30 ms more,
and the child's RSS is **~146 MB**. That is cheap as a short-lived child.
Keeping it in the Host's process would add pi's whole module graph to the
Host's memory.

Two ways to avoid the child:

- Read `auth.json` directly. The adapter owns it, and it gives
  `{id: type}` without parsing a secret into anything. But that cannot list
  the 43 providers, and it misses env-var and ambient sources.
- `cli.js auth check --provider X --json --no-refresh` is one process *per
  provider*.

The listing child still makes one ambient probe:
`access ~/.config/gcloud/application_default_credentials.json`.

**Confidence: high.**

## 5. Sign-out

**Answer:** `runtime.logout(providerId)` deletes the entry under the same
lock, and the status becomes `{configured:false}`. A running child then
behaves like this:

- Its next request fails at once with
  `stopReason:"error", "Provider is not configured: anthropic"`. It does not
  keep using a cached key, and nothing reaches the provider.
- The model stays in `get_available_models` until the snapshot is refreshed.
  After `/workbench-reload-auth` the child reports
  `{"availableProviders":[]}`.

`logout` only removes what `auth.json` holds. A provider configured through
an env var or an ambient source stays configured, per pi's help text:
"environment variables and models.json stay".

Evidence: `q3-shared.json` `C_signOut`. After logout, `auth.json` is `{}`, the
provider saw no request, and the model was still listed before the reload.

**Confidence: high.**

## 6. What contradicts adr/0004

1. **"A running pi doesn't see a new credential, so signing in or out
   restarts idle Session children."** This is only half true.
   - A running child re-reads `auth.json` on every request. New keys, other
     processes' token refreshes and sign-outs all take effect without a
     restart.
   - What goes stale is only the *list of available models*. An
     adapter-extension command calling `ctx.modelRegistry.refresh()` fixes
     that in place and keeps the session. This was tested on an idle child only.
   - Restarting still works, but it is not required.
2. **"Sign-in … against the private `auth.json`" is right, but OAuth sign-in
   is not offline.** `PI_OFFLINE=1` gates only model-catalog and version
   requests. Login and refresh still call the provider, through endpoints pi
   hard-codes.
3. **`--no-skills` does not stop discovery reads.** This is outside sign-in,
   but the spike observed it. With `--no-skills`, `get_commands` lists no
   skills, yet the child still lists `~/.agents/skills` and reads
   `find-skills/SKILL.md` (`readdirSync`/`existsSync` in the trace;
   `package-manager.js` collects them and `resource-loader.js` filters them
   out afterwards). The resources are not *loaded*, but HOME is still read.
   The ADR's "pi's own discovery is off" is too strong.
4. Everything else in the ADR held: the private agent dir, the `rpc-entry`
   entry point, and SDK sign-in in an auth-runner child.

## ~/.pi was not touched

- **The fs trace has zero lines under `~/.pi/agent`.** That covers every
  runner and RPC child in every script (`piAgentTouches: []` everywhere).
- **A stat-only snapshot of `~/.pi/agent` was identical before and after
  each script** (`homePiAgentDiff: []`). It records the names, sizes, mtimes
  and ctimes of the top-level entries, and reads no file contents.
- **Code paths checked for a fallback:**
  - `getAgentDir()` falls back to `~/.pi/agent` only when
    `PI_CODING_AGENT_DIR` is unset (`dist/config.js`).
  - `ModelRuntime.create` defaults `authPath` and `modelsPath` from
    `getAgentDir()`.
  - `AuthStorage` keeps a module-level `sharedAuthFileReadState`.
  - The config code warns against caching the agent dir at load. The runner
    sets the env *and* passes explicit paths.
  - Docs list nothing else (`environment-variables.md`). `PI_PACKAGE_DIR` is
    unrelated.
- **Caveat:** this worktree itself lives under `~/.pi/.state/threads/…`
  (where the harness puts worktrees). So the spike's own files and
  `node_modules` are physically under `~/.pi`, and the trace allowlists the
  spike dir. Nothing under `~/.pi/agent` was read or written.
- **Foreign reads under HOME** were only
  `~/.config/gcloud/application_default_credentials.json` (an ambient probe)
  and `~/.agents/skills/**` (see 6.3).

All spawned processes had exited at the end:
`ps -axo pid,ppid,command | grep -E "pi-auth|rpc-entry|auth-runner"` printed
nothing. The temp dirs were deleted.

## Recommendations for the pi adapter

1. **Auth-runner: one per sign-in, plus one short-lived listing.**
   - Use the `auth-runner.mjs` protocol shape: prompt, prompt_closed, event,
     result, with cancel as an `AbortSignal`.
   - Set `PI_CODING_AGENT_DIR` *and* pass explicit `authPath`,
     `modelsPath` and `modelsStorePath`.
   - Call `settleCredentialWrites()` before exit.
   - Keep the runner alive through the whole OAuth flow, because it hosts the
     loopback callback server.
2. **Map events to UI:**
   - `auth_url` → an "Open browser" button.
   - `manual_code` → an optional paste field, which closes on
     `prompt_closed`.
   - `device_code` → show the code and the link, with a countdown from
     `expiresInSeconds`.
   - `progress` → a status line.
   - `select`/`text`/`secret` → form fields.
   - Success comes only from the `result`, never from the browser page.
3. **No restart after sign-in or sign-out.** Ship a command in the adapter's
   extension (`/workbench-reload-auth` here) that calls
   `ctx.modelRegistry.refresh({allowNetwork:false})` and reports the
   available providers by `appendEntry`. Send it to every live child after
   the runner reports a result. Credentials themselves need nothing: pi
   re-reads them per request.
4. **Create the agent dir as 0700** before anything else. pi only sets 0600
   on `auth.json` when it creates the file.
5. **Never write `auth.json` yourself.** Only pi's `modify` path holds the
   lock, and every other process trusts that lock. Reading it for display is
   fine, but listing through the runner is safer and also shows env and
   ambient sources.
6. **Map refresh failures.** Turn `OAuth refresh failed for <id>` into a
   "sign in again to <provider>" state for the provider. pi keeps the dead
   credential, and every Session will retry it.
7. **Fix adr/0004's Consequences:** "a running pi re-reads credentials; the
   adapter refreshes its model list".
8. **Fix the `--no-skills` wording,** or decide on a private HOME for pi's
   *own* process while the agent's shell gets the real HOME.

## Not verified

- **Real providers.** No real OAuth, device-code or API call was made, except
  the one accidental token POST described in Q1. Response shapes come from
  pi's parsers, not from live servers.
- **The other OAuth providers.** `openai`, `openai-codex`, `xai`,
  `kimi-coding`, `meta`, `openrouter` and `radius` were not exercised.
- **Crash behaviour.** I did not test a process dying mid-write (truncated
  `auth.json`) or while holding the lock (30 s stale window). Both come from
  reading the source.
- **`ctx.modelRegistry.refresh()` mid-turn.** It was only tested on an idle
  child. It was not tested while a turn is streaming, or with a command sent
  while the child is busy.
- **`switch_session` as a refresh path.** `new_session` rebuilds the snapshot;
  `switch_session` was not tested.
- **Unmodified pi networking.** pi tries to replace `globalThis.fetch`, and
  the shim kept its own. Real pi networking (undici, proxies) was not
  exercised.
