# Spike: the Agent's network narrowed through nono's proxy

Throwaway. This spike answers ADR 0017's open questions for Phase 4 slice 2:

- Does Node's HTTPS work through nono's token-guarded proxy?
- What does `claude` need to reach?

The probes ran on macOS 27 (arm64) and in a Linux container (OrbStack, kernel 7.2,
`node:24`). The pinned nono was v0.84.0. I read nono's source and docs at tag
`v0.84.0`; the files are cited below.

**Short answer: yes, and with one profile key.** A plain hostname in
`network.allow_domain` makes nono run a CONNECT proxy in its supervisor. That
proxy filters by hostname and doesn't intercept TLS.

- **The kernel blocks every other route.** On macOS, Seatbelt allows outbound
  traffic only to `localhost:<proxy port>`. On Linux, seccomp-notify does the
  same, with Landlock on top.
- **pi's undici, Node's `fetch` and `node:https`, curl and `claude` all go
  through the proxy unchanged.** That holds on Node 26 and on Electron's Node
  24.24.
- **macOS DNS needs two raw Seatbelt deny rules.** nono leaves it open, and
  those rules close it with nothing else breaking (see Caveats). Linux
  already blocks it.
- **Nothing the Workbench passes needs to change.** nono adds the proxy
  variables to the child's env after our `allow_vars` filter, so they reach it.

## What a child gets

nono adds these variables to the child's env (`crates/nono-proxy/src/server.rs:634-697`):

- `HTTP_PROXY`, `HTTPS_PROXY`, `http_proxy` and `https_proxy`, each set to
  `http://nono:<token>@127.0.0.1:<port>`;
- `NO_PROXY` and `no_proxy`, set to `localhost,127.0.0.1`;
- `NODE_USE_ENV_PROXY=1` and `NONO_PROXY_TOKEN`.

It sets no CA variables, because a plain host allowlist is never intercepted.
Variables that `allow_vars` leaves out stay out (`SECRET` didn't arrive).

## What got through

`probe.mjs`, `https-probe.mjs` and `pi-probe.mjs` each ran under a profile with
`allow_domain: ["api.anthropic.com"]` and `open_port: [47123]`:

|                                                                                                                   | macOS                                                     | Linux                  |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------- |
| `fetch` / `node:https` / curl to the allowed host                                                                 | 401, as expected without a key                            | 401                    |
| pi's own dispatcher (`configureHttpDispatcher`, undici `EnvHttpProxyAgent`), Node 26 and Electron 45 (Node 24.24) | 401                                                       | not run                |
| any other host, https or http                                                                                     | refused by the proxy                                      | refused                |
| direct TCP to an IP, ignoring the proxy (`curl --noproxy '*'` too)                                                | EPERM                                                     | EACCES                 |
| localhost on the opened port                                                                                      | connects                                                  | connects               |
| localhost on any other port                                                                                       | EPERM                                                     | EACCES                 |
| DNS lookup                                                                                                        | resolves (mDNSResponder is allowed), unless denied, below | fails (UDP is blocked) |
| UDP                                                                                                               | blocked                                                   | EPERM                  |

Without network rules, everything connects, which is the current state.

### Local models

Loopback is in `NO_PROXY`, so clients connect to a local model directly. The
sandbox blocks that unless the port is in `open_port`. That needs one port per
configured local `baseUrl`. `open_port: [0]` would allow all of localhost, but
on macOS only.

### `claude`

`claude` 2.1.358 is a native binary. I ran it signed-out, with a fake API key,
under `allow_domain: ["api.anthropic.com"]`. It made 9 requests to
`api.anthropic.com` and answered "Invalid API key", which means it reached the
API. The proxy refused two hosts:

- `downloads.claude.ai`, its update check;
- `http-intake.logs.us5.datadoghq.com`, telemetry.

Neither stopped it. Refreshing a Claude subscription's sign-in (OAuth) wasn't
tried. pi-ai uses `platform.claude.com/v1/oauth/token`, and `claude` probably
does too.

## Hosts per provider

These are pi 1.11.0's hosts, from `pi-ai`'s provider data and OAuth modules:

| Provider                 | Inference                                                                   | Token refresh                                         |
| ------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------- |
| anthropic, claude-bridge | `api.anthropic.com`                                                         | `platform.claude.com`                                 |
| openai                   | `api.openai.com`                                                            | none                                                  |
| openai-codex (ChatGPT)   | `chatgpt.com`                                                               | `auth.openai.com`                                     |
| github-copilot           | `api.individual.githubcopilot.com` (Enterprise: `copilot-api.<domain>`)     | `github.com`, `api.github.com`                        |
| google                   | `generativelanguage.googleapis.com`                                         | `oauth2.googleapis.com`                               |
| openrouter               | `openrouter.ai`                                                             | `openrouter.ai`                                       |
| xai, kimi, meta, radius  | `api.x.ai`, `api.kimi.com`/`api.moonshot.*`, `api.meta.ai`, `radius.pi.dev` | `auth.x.ai`, `auth.kimi.com`, `auth.meta.com`, radius |

With `PI_OFFLINE=1`, which the workbench already sets, pi makes no other
requests at startup.

nono has its own lists in `crates/nono-cli/data/network-policy.json`:

- `llm_apis` covers most of the inference hosts above, but not the token hosts,
  `chatgpt.com` or Copilot.
- Its `claude-code` profile adds the package registries, GitHub, GitLab,
  sigstore and documentation sites.

## What narrowing breaks

These run inside the sandbox and would fail unless their hosts are allowed:

- the Agent's `pnpm`/`npm install` (`registry.npmjs.org`);
- `git fetch`/`clone` over https;
- `curl` to anything else;
- web docs lookups.

Clients that ignore proxy variables, such as ssh and raw sockets, just fail.
`git push` over ssh fails already.

## Caveats

- **DNS on macOS is open by default, and two rules close it.** nono lets the
  child reach `/var/run/mDNSResponder`, so it can resolve any name, and the
  names it looks up can carry data out. Its `CapabilitySet::block_dns()`
  turns that off, but nono's CLI never calls it, so there's no flag or
  profile key. We already add raw Seatbelt rules for git, and two more deny
  rules override nono's allow:

  ```jsonc
  "unsafe_macos_seatbelt_rules": [
    "(deny network-outbound (path \"/private/var/run/mDNSResponder\"))",
    "(deny network-outbound (path \"/var/run/mDNSResponder\"))"
  ]
  ```

  `dns-probe.mjs` shows what happens with them:

  - Outside names don't resolve: `example.com` gives ENOTFOUND, and
    `dscacheutil` finds nothing.
  - `localhost` still resolves, from `/etc/hosts`.
  - Everything that goes through the proxy works unchanged, because the proxy
    resolves names in the supervisor: Node and pi on Electron, curl,
    `git ls-remote` to an allowed host, and `claude`.
  - A local model by name (`localhost:<port>`) still connects.

  That matches Linux, where the child can't resolve names either.

- **The proxy token isn't checked for tunnels.** Plain CONNECT accepts a request
  without the token (`crates/nono-proxy/src/connect.rs:180-196`), because
  undici doesn't send it. The docs say otherwise. Another local process could
  use the proxy, but only to reach allowed hosts.
- **Linux can fail open.** If the Linux sandbox policy is `landlock`/`external`,
  or on WSL2 with `insecure_proxy`, the host check is skipped
  (`crates/nono-cli/src/execution_runtime.rs:704-742`). We use neither.
- **Every decision is audited.** Each allow and deny becomes a
  `NetworkAuditEvent` (host, port, decision, reason) in the session's
  `audit-events.ndjson` (`crates/nono-cli/src/supervised_runtime.rs:345-356`).
  That's slice 3's Audit Trail.
- **HTTP/2, WebSockets and SSE pass through a tunnel** as opaque bytes.

## Reproduce

```sh
cd spikes/nono-network && source env.sh
node -e 'require("http").createServer((q,s)=>s.end("hi")).listen(47123)' &
LOCAL_PORT=47123 $NONO run --silent --allow-cwd --read "$NODE_DIR" \
  --allow-domain api.anthropic.com --open-port 47123 -- "$NODE_BIN" probe.mjs
```

`pi-probe.mjs` and `dns-probe.mjs` need `PI_DISPATCHER` set to pi's
`dist/core/http-dispatcher.js`, and a profile that reads it. Add `-vv` to see
each proxy decision on stderr.

## Decided

These were agreed with the owner:

- **What the Agent reaches:** model providers, plus the npm registry and
  GitHub, each named in the Sandbox View.
- **Which providers:** only those the person has signed in to, plus a port for
  each configured local model, all fixed when the Agent starts.
- **DNS:** denied on macOS with the two Seatbelt rules above.
