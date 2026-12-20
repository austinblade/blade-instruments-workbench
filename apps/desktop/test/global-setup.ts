import { execFileSync, spawnSync } from "node:child_process"

import { SCRIPTED_HOST } from "./world.ts"

/*
 * Around the `@desktop` Seam. Before: build the Workbench, which the Hosts
 * serve, so a Scenario never runs against a stale build. After: fail if any
 * Host a Scenario started is still running, and stop it.
 */
export function setup() {
  const build = spawnSync("pnpm", ["--filter", "@workbench/web", "build"], {
    stdio: ["ignore", "ignore", "inherit"],
  })
  if (build.status !== 0) throw new Error("The Workbench didn't build")
}

export function teardown() {
  const strays = execFileSync("ps", ["-Ao", "pid=,command="], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((line) => line.includes(SCRIPTED_HOST))
    .map((line) => Number(line.trim().split(/\s+/)[0]))
  for (const pid of strays) process.kill(pid, "SIGKILL")
  if (strays.length > 0)
    throw new Error(
      `${strays.length} Host(s) outlived their Scenario: ${strays.join(", ")}`
    )
}
