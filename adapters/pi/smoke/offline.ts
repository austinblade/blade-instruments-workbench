import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import type { ProcessRunner } from "@workbench/sandbox"

/*
 * Keeping a check that runs the real pi offline, and proving it stayed so:
 * every pi child starts with net-guard.mjs preloaded, which refuses any
 * connection off this machine and logs each attempt. The smoke's and the
 * end-to-end check's, never the Host's.
 */

const GUARD = fileURLToPath(new URL("./net-guard.mjs", import.meta.url))

/** `runner`, with every child it starts guarded and logged to `log`. */
export function guarded(runner: ProcessRunner, log: string) {
  const children = new Set<number>()
  const guardedRunner: ProcessRunner = {
    start(spec) {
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
