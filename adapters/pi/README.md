# pi adapter

`createPiRuntime` composes one pinned RPC child per open Session with
short-lived Accounts children. Both start via the Process Runner, share a
private agent directory within the Host's State Dir, and stop by closing
stdin. The Accounts runner projects provider data and interaction steps, not
Credentials or raw provider diagnostics. After Sign-in or Sign-out, idle
Sessions refresh their model lists immediately; running Sessions wait until
the Run settles. The refresh command never enters the model's conversation.

The adapter doesn't rediscover or resume Sessions after a Host restart.
The Accounts port supports a single API key, browser sign-in, and device
code sign-in. Multi-field provider forms are not offered.

## Verification

- `pnpm verify` runs the full Agent Runtime Contract Suite through the
  composed adapter, with recorded Session RPC replies and a scripted
  Accounts child. It also tests the Accounts runner and Process Runner.
- `pnpm smoke` uses the pinned package with a synthetic temporary HOME,
  a synthetic API key, and a local fake model. It checks reply streaming,
  tools, stop, steering (and taking steers back), choosing a model
  mid-Run, usage, API-key sign-in and
  sign-out, refresh, and shutdown.
  The Node smoke's guard checks
  that its client connects only to the local model; it is not a sandbox.
- `pnpm smoke --capture` recaptures the seven wire fixtures. Dynamic IDs,
  paths and times are normalized, and system prompts are omitted.
