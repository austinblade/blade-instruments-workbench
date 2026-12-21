import { describe, expect, test } from "vitest"

import { generateBranchName, resolveBaseBranch } from "./base-branch.ts"
import { evaluateFinishReport, type FinishContext } from "./finish.ts"

describe("resolveBaseBranch", () => {
  test("prefers remembered over remote default over local main/master", () => {
    expect(
      resolveBaseBranch({
        remembered: "release",
        remoteDefault: "develop",
        localBranches: ["main", "develop", "release"],
      })
    ).toEqual({ branch: "release", source: "remembered" })

    expect(
      resolveBaseBranch({
        remembered: null,
        remoteDefault: "develop",
        localBranches: ["main", "develop"],
      })
    ).toEqual({ branch: "develop", source: "remote" })

    expect(
      resolveBaseBranch({
        remembered: null,
        remoteDefault: null,
        localBranches: ["feature", "main"],
      })
    ).toEqual({ branch: "main", source: "local" })

    expect(
      resolveBaseBranch({
        remembered: null,
        remoteDefault: null,
        localBranches: ["feature"],
      })
    ).toEqual({ branch: null, source: "unresolved" })
  })
})

describe("generateBranchName", () => {
  test("avoids already taken branch names", () => {
    const seq = [0, 0, 0.5, 0.5]
    let i = 0
    const rng = () => seq[i++ % seq.length] ?? 0
    const first = generateBranchName([], rng)
    const second = generateBranchName([first], () => 0.5)
    expect(first).toMatch(/^wb\/[a-z]+-[a-z]+$/)
    expect(second).not.toBe(first)
  })
})

describe("evaluateFinishReport", () => {
  const readyCtx: FinishContext = {
    repo: true,
    worktree: true,
    branch: "wb/fix",
    ahead: 2,
    behind: 0,
    uncommitted: 0,
    baseExists: true,
    merged: false,
    receiving: { path: "/repo", branch: "main", clean: true },
  }
  const main = { branch: "main", source: "local" as const }

  test("returns ready when clean, ahead, and receiving tree is clean on base", () => {
    const report = evaluateFinishReport(readyCtx, main)
    expect(report.verdict).toBe("ready")
    expect(report.blockers).toEqual([])
  })

  test("blocks when worktree has uncommitted changes or receiving tree is dirty", () => {
    const report = evaluateFinishReport(
      {
        ...readyCtx,
        uncommitted: 2,
        receiving: { path: "/repo", branch: "other", clean: false },
      },
      main
    )
    expect(report.verdict).toBe("blocked")
    expect(report.blockers).toEqual([
      "uncommitted",
      "receiving-elsewhere",
      "receiving-dirty",
    ])
  })

  test("reports merged when branch is already merged with nothing ahead", () => {
    const report = evaluateFinishReport(
      { ...readyCtx, ahead: 0, merged: true },
      main
    )
    expect(report.verdict).toBe("merged")
  })
})
