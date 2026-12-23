import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { fileURLToPath } from "node:url"

import type { ProcessRunner } from "@workbench/sandbox"

/*
 * Keeping a check that runs the real pi offline, and proving it stayed so:
 * every pi child starts with net-guard.mjs preloaded, which refuses any
 * connection off this machine and logs each attempt. The smoke's and the
 * end-to-end check's, never the Host's.
 */

const GUARD = fileURLToPath(new URL("./net-guard.mjs", import.meta.url))

/** The checks' own Claude Code, which only signs in and out (adr/0012). */
const FAKE_CLAUDE = fileURLToPath(new URL("./fake-claude", import.meta.url))

/** `path` with the checks' fake Claude Code ahead of any installed one. */
export const withFakeClaude = (path = "") =>
  [FAKE_CLAUDE, path].filter(Boolean).join(delimiter)

/**
 * `runner`, with every child it starts guarded and logged to `log`. The
 * fake Claude Code is the one child that isn't Node, so it runs as it is.
 */
export function guarded(runner: ProcessRunner, log: string) {
  const children = new Set<number>()
  const guardedRunner: ProcessRunner = {
    start(spec) {
      if (spec.command === join(FAKE_CLAUDE, "claude"))
        return runner.start(spec)
      const child = runner.start({
        ...spec,
        args: ["--import", GUARD, ...spec.args],
        env: { ...spec.env, WORKBENCH_NET_GUARD_LOG: log },
      })
      if (child.pid) children.add(child.pid)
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
  for (const pid of children)
    assert.ok(
      attempts.some(
        (attempt) => attempt.pid === pid && attempt.kind === "armed"
      ),
      `pi child ${pid} ran unguarded`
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
