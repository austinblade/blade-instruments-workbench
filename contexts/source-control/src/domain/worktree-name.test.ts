import { expect, test } from "vitest"

import { generateBranchName } from "./base-branch.ts"
import { branchNameFor, isGeneratedBranchName } from "./worktree-name.ts"

test("a generated branch name is told from a person's", () => {
  for (const random of [0, 0.3, 0.6, 0.99])
    expect(isGeneratedBranchName(generateBranchName([], () => random))).toBe(
      true
    )
  expect(isGeneratedBranchName("wb/work-4821")).toBe(true)
  for (const branch of [
    "main",
    "wb/export-json",
    "wb/calm",
    "wb/calm-ridge-2",
    "feat/calm-ridge",
    "subagent/scout-a1b2",
  ])
    expect(isGeneratedBranchName(branch)).toBe(false)
})

test("a branch is named for its work, without filler or accents", () => {
  expect(branchNameFor("Export as JSON", [])).toBe("wb/export-json")
  expect(branchNameFor("Fix the café's menu / prices!", [])).toBe(
    "wb/fix-cafes-menu-prices"
  )
})

test("a long name is cut between words", () => {
  const branch = branchNameFor(
    "Rebuild notification delivery pipeline retries completely",
    []
  )
  expect(branch).toBe("wb/rebuild-notification-delivery-pipeline")
})

test("a taken name gets the next free number", () => {
  expect(branchNameFor("Export JSON", ["wb/Export-JSON"])).toBe(
    "wb/export-json-2"
  )
  expect(
    branchNameFor("Export JSON", ["wb/export-json", "wb/export-json-2"])
  ).toBe("wb/export-json-3")
})

test("a name with nothing a branch can hold names none", () => {
  expect(branchNameFor("日本語", [])).toBeNull()
  expect(branchNameFor("the", [])).toBeNull()
})
