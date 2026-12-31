---
status: accepted
date: 2026-12-31
---

# The sandboxed Agent holds Stand-in Credentials, never the Keychain

adr/0017 put the Agent under nono with the `default` groups that keep it
out of the macOS Keychain. adr/0012 had said Claude Code's policy must let
it reach the Keychain, where `claude auth login` keeps its login, and 0017
didn't. So every sandboxed Session on Claude Code failed at once:
`claude` found no login and exited. We don't want the Agent to reach the
whole Keychain, by default or at all, to fix that.

## Decisions

- **The Host keeps the Credential; the Agent holds a stand-in.** A start
  names each Credential it is given (`ProcessStart.credentials`): the
  variable that holds it, the file the Host keeps it in, the https origin
  it is for and how it is sent. Under nono the runner renders it as a
  `network.custom_credentials` route. nono's supervisor reads the file,
  outside the sandbox, and gives the child a stand-in in that variable and
  the route's address on `localhost` in a base-URL variable. Its proxy
  swaps the stand-in for the Credential on the way to the origin, and
  turns away a request without it. Nothing the Agent can read holds the
  Credential: the file is in the State Dir, which no Policy grants.
- **A runner without a sandbox gives the Credential itself**, read from
  the same file into the same variable. The Agent then reaches the origin
  directly, as it could reach everything anyway.
- **The Keychain stays out of reach.** nono's `deny_keychains_*` groups
  stay in every profile. Nothing the workbench starts under nono needs the
  Keychain.
- **Claude Code's Credential is a token from `claude setup-token`**, kept
  at `<pi's State Dir>/credentials/claude-code`, mode 0600, outside pi's
  agent and session folders, which the Agent may change. It is a
  subscription OAuth token (`sk-ant-oat01-…`) that lasts a year, so the
  Agent never refreshes it and `platform.claude.com` is no longer one of
  Claude Code's Sites. Signing in runs `claude setup-token` on a pty: the
  person opens the page it prints and pastes the code back, as before, and
  the Host keeps the token it prints. The person can paste a token they
  made themselves instead. Signing out deletes the file. Claude Code is
  signed in when the file is there; `claude auth status` and the
  Keychain login it reads are no longer asked.
- **The Agent's `claude` sends it as `CLAUDE_CODE_OAUTH_TOKEN`** to
  `ANTHROPIC_BASE_URL`, which nono sets for a route named `anthropic`. pi
  doesn't read either: it reads `ANTHROPIC_API_KEY` and its kin, and gives
  its own Anthropic client the model's base URL. So a person signed in to
  pi's Anthropic with an API key still reaches `api.anthropic.com` the way
  0017 says, beside Claude Code's route.
- **A Site reached through a route says so.** `SandboxSite` gains
  `standIn`, and the Sandbox View shows it. A route's origin isn't in
  `allow_domain`; the route is the only way the Agent reaches it, unless
  another Site of the same host is listed without one.

## Consequences

- Signing in to Claude Code once more is needed after this change, since
  the old login is in the Keychain. That login is left there, unused.
- A `setup-token` token can't do Remote Control or claude.ai connectors.
  The workbench uses neither. It counts against the same subscription.
- nono's route sends the request over TLS itself; the Agent speaks plain
  HTTP to nono on `localhost`. No CA is installed, and TLS between the
  Agent and its other Sites is still tunnelled, never intercepted.
- The stand-in is only as secret as nono's session token, which it
  wraps. It works through that nono, for that origin, while the Agent
  runs, and nowhere else.

## Not now

pi's own providers keep their keys in pi's `auth.json`, in its agent dir,
which the Agent may read. Giving them stand-ins is the next change.
Credentials from a keystore or a password manager (nono's `op://` and
kin) wait for a person who needs them.
