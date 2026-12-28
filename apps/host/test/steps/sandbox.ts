import { mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

import type { SessionSandbox } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for features/sessions/sandbox-the-agent.feature, at the `@host`
 * Seam: whether the Host sandboxes its Agents, as it decided at start from
 * WORKBENCH_SANDBOX and whether nono can run here, and the Policy it lists
 * for each Session. What nono enforces is processes-nono's to prove.
 */

/** The Session's sandbox, as the Host lists it. */
async function sandbox(): Promise<SessionSandbox | undefined> {
  return (await world().listed())?.sandbox
}

/** The sandboxed Session's Policy: it fails the Scenario if there's none. */
async function policy() {
  const listed = await sandbox()
  if (listed?.state !== "sandboxed")
    throw new Error(`The Session isn't sandboxed: ${JSON.stringify(listed)}`)
  return listed
}

export const sandboxSteps: Steps = (step) => {
  // ---- Given ---------------------------------------------------------------

  step("the sandbox is on", () => {
    world().sandbox = { mode: "auto", runs: true }
  })

  step("the sandbox is off", () => {
    world().sandbox = { mode: "none", runs: true }
  })

  step("the sandbox is required", () => {
    world().sandbox.mode = "nono"
  })

  step("nono can't run here", () => {
    world().sandbox.runs = false
  })

  step("{string} exists", (path: string) => {
    const file = world().path(path)
    world().project(dirname(path))
    writeFileSync(file, "# Instructions\n")
  })

  step(
    "my tools keep caches in {string} and {string}",
    (first: string, second: string) => {
      for (const path of [first, second])
        mkdirSync(world().path(path), { recursive: true })
    }
  )

  // ---- When ----------------------------------------------------------------

  step("I try to open a Session in {string}", async (path: string) => {
    const w = world()
    w.project(path)
    w.refused = undefined
    try {
      w.sessionId = await (await w.mine()).open(path)
    } catch (error) {
      w.refused = (error as Error).message
    }
  })

  // ---- Then ----------------------------------------------------------------

  step(
    "the Session says its Agent is sandboxed to {string}",
    async (path: string) => {
      const { changes } = await policy()
      expect(changes).toContainEqual({
        path: world().path(path),
        why: "folder",
      })
    }
  )

  step("the Session says its Agent is not sandboxed", async () => {
    expect((await sandbox())?.state).toBe("unsandboxed")
  })

  step("the Session's Agent may change {string}", async (path: string) => {
    const { changes } = await policy()
    expect(changes.map((grant) => grant.path)).toContain(world().path(path))
  })

  step(
    [
      "the Session's Agent may change {string}, for its tools' caches",
      "it may change {string}, for its tools' caches",
    ],
    async (path: string) => {
      const { changes } = await policy()
      expect(changes).toContainEqual({
        path: world().path(path),
        why: "caches",
      })
    }
  )

  step("it may not change {string}", async (path: string) => {
    const { changes } = await policy()
    expect(changes.map((grant) => grant.path)).not.toContain(world().path(path))
  })

  step("it may read {string}", async (path: string) => {
    const { reads } = await policy()
    expect(reads).toContainEqual({
      path: world().path(path),
      why: "instructions",
    })
  })

  step("it may reach the network", async () => {
    expect((await policy()).reaches).toBe("network")
  })

  step("the Host refuses, saying the sandbox can't run here", () => {
    expect(world().refused).toMatch(/sandbox can't run here/)
  })

  step("no Agent started", () => {
    expect(world().runtime.opened).toBe(0)
  })
}
