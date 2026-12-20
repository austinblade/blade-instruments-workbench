# pi Session adapter

`PiRuntime` implements `AgentRuntime` with one pinned pi RPC child per open
Session. Pass a Process Runner, a private State Dir folder, and an `accounts`
implementation. The adapter delegates all four Account operations to that
implementation; it doesn't read or write Credentials. In composition, call
`refreshModels()` after Sign-in or Sign-out and implement `accounts.usableBy`
using the child's `availableProviders(sessionId)` snapshot. Idle children
refresh before `refreshModels()` resolves; a working or starting Run defers
refresh until idle. Deferred failures are sent to the adapter log. The private
command never enters the model's conversation.

The adapter keeps its open Sessions in memory; it doesn't yet discover or
resume saved Sessions after Host restart.

## Verification

- `pnpm --filter @workbench/pi test:session` runs the unmodified Agent Runtime
  Contract Suite's six Session tests against the captured RPC records. It
  deliberately leaves the six Account tests to the composed implementation.
- `pnpm exec vitest run --project unit adapters/pi adapters/processes-node`
  exercises JSONL framing and the Node Process Runner.
- From the repository root, run the real smoke with:

  ```sh
  node --input-type=module -e '
    import { createProcessRunner } from "./adapters/processes-node/src/index.ts"
    import { smoke } from "./adapters/pi/smoke/session.ts"
    await smoke(createProcessRunner())
  '
  ```

  It runs the pinned package with a synthetic temporary HOME, synthetic
  Credentials, and a local fake model. Its test-only network guard restricts
  the Node client to loopback and checks that the only connections were to the
  fake model. To recapture `fixtures/*.jsonl`, pass `true` as the second argument
  to `smoke`. These are real wire records with paths, dynamic IDs and times
  normalized and system prompts omitted. They cover open, reply, tool call,
  stop and steer.
