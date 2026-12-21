import { expect, test } from "vitest"

import { MOST_FOUND, rankFiles } from "./find-files.ts"

test("a file whose name starts with the query comes first", () => {
  const paths = ["src/preexport.ts", "export/cli.ts", "src/export.ts"]
  expect(rankFiles(paths, "export")).toEqual([
    "src/export.ts",
    "src/preexport.ts",
    "export/cli.ts",
  ])
})

test("a name holding the query beats a path holding it", () => {
  expect(rankFiles(["export/a.ts", "src/my-export.ts"], "export")).toEqual([
    "src/my-export.ts",
    "export/a.ts",
  ])
})

test("ties go to the shorter path, then alphabetical", () => {
  const paths = ["test/export.test.ts", "b/export.ts", "a/export.ts"]
  expect(rankFiles(paths, "exp")).toEqual([
    "a/export.ts",
    "b/export.ts",
    "test/export.test.ts",
  ])
})

test("case doesn't matter", () => {
  expect(rankFiles(["src/README.md", "src/cli.ts"], "readme")).toEqual([
    "src/README.md",
  ])
  expect(rankFiles(["src/readme.md"], "README")).toEqual(["src/readme.md"])
})

test("a path that doesn't hold the query isn't found", () => {
  expect(rankFiles(["src/cli.ts", "docs/guide.md"], "export")).toEqual([])
})

test("an empty query finds the shortest paths first", () => {
  expect(rankFiles(["src/cli.ts", "a.ts", "README.md"], "")).toEqual([
    "a.ts",
    "README.md",
    "src/cli.ts",
  ])
})

test(`at most ${MOST_FOUND} are found`, () => {
  const paths = Array.from({ length: 30 }, (_, i) => `src/file-${i}.ts`)
  const found = rankFiles(paths, "file")
  expect(found).toHaveLength(MOST_FOUND)
  expect(found[0]).toBe("src/file-0.ts")
})
