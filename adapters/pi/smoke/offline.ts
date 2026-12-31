import assert from "node:assert/strict"
import { appendFileSync, readFileSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import type { ProcessRunner } from "@workbench/sandbox"

/*
 * Keeping a check that runs the real pi offline, and proving it stayed so:
 * every pi child starts with net-guard.mjs preloaded, which refuses any
 * connection off this machine and logs each attempt. The smoke's and the
 * end-to-end check's, never the Host's.
 */

const GUARD = fileURLToPath(new URL("./net-guard.mjs", import.meta.url))

/** The checks' own Claude Code, which only makes a token (adr/0018). */
const FAKE_CLAUDE = fileURLToPath(new URL("./fake-claude", import.meta.url))

/** `path` with the checks' fake Claude Code ahead of any installed one. */
export const withFakeClaude = (path = "") =>
  [FAKE_CLAUDE, path].filter(Boolean).join(delimiter)

/**
 * `runner`, with every pi child it starts guarded and logged to `log`.
 * The fake Claude Code isn't Node, nor are the Host's other starts, so
 * they run as they are.
 */
export function guarded(runner: ProcessRunner, log: string) {
  const children = new Set<number>()
  // A sandboxed child may write the log, so it is there to be granted.
  appendFileSync(log, "")
  const guardedRunner: ProcessRunner = {
    // A terminal is the person's or a sign-in's, never pi's: the only one a
    // check starts is the fake `claude setup-token`, which isn't Node.
    ...(runner.startPty && { startPty: runner.startPty.bind(runner) }),
    start(spec) {
      // pi's children are Node; the Host's git, and the fake Claude Code,
      // aren't.
      if (
        spec.command === join(FAKE_CLAUDE, "claude") ||
        (spec.purpose !== "agent" && spec.purpose !== "sign-in")
      )
        return runner.start(spec)
      const n = children.size + 1
      const child = runner.start({
        ...spec,
        args: ["--import", GUARD, ...spec.args],
        env: {
          ...spec.env,
          WORKBENCH_NET_GUARD_LOG: log,
          WORKBENCH_NET_GUARD_CHILD: String(n),
        },
        needs: {
          read: [...(spec.needs?.read ?? []), dirname(GUARD), FAKE_CLAUDE],
          write: [...(spec.needs?.write ?? []), log],
        },
      })
      if (child.pid) children.add(n)
      return child
    },
  }
  return { runner: guardedRunner, children }
}

/**
 * Every guarded child was guarded, and none connected anywhere but the
 * local model at `modelBaseUrl`.
 */
export function assertStayedOffline(
  log: string,
  children: Set<number>,
  modelBaseUrl: string
) {
  const attempts = readFileSync(log, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
  for (const child of children)
    assert.ok(
      attempts.some(
        (attempt) => attempt.child === child && attempt.kind === "armed"
      ),
      `pi child ${child} ran unguarded`
    )
  assert.deepEqual(
    attempts.filter(
      (attempt) =>
        attempt.kind !== "armed" &&
        (!attempt.allowed ||
          String(attempt.port) !== new URL(modelBaseUrl).port)
    ),
    []
  )
}
