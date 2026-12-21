import { expect, test } from "vitest"

import { readPatch } from "./patch"

test("a patch's hunks are its lines before and after, numbered from where they start", () => {
  const { hunks, additions, deletions } = readPatch(
    [
      "--- src/export.ts",
      "+++ src/export.ts",
      "@@ -12,3 +12,4 @@",
      "   const rows = buildRows(entries)",
      "-  writeCsv(rows)",
      "+  if (json) writeJson(rows)",
      "+  else writeCsv(rows)",
      " }",
      "@@ -40,2 +41,2 @@",
      "-a",
      "+b",
      " c",
    ].join("\n")
  )
  expect(hunks).toEqual([
    {
      oldText: "  const rows = buildRows(entries)\n  writeCsv(rows)\n}",
      newText:
        "  const rows = buildRows(entries)\n  if (json) writeJson(rows)\n  else writeCsv(rows)\n}",
      startLine: { old: 12, new: 12 },
      unchanged: 11,
    },
    {
      oldText: "a\nc",
      newText: "b\nc",
      startLine: { old: 40, new: 41 },
      unchanged: 25,
    },
  ])
  expect([additions, deletions]).toEqual([3, 2])
})

test("a new file's patch adds every line, from line 1", () => {
  expect(readPatch("@@ -0,0 +1,2 @@\n+one\n+two")).toEqual({
    hunks: [
      {
        oldText: "",
        newText: "one\ntwo",
        startLine: { old: 1, new: 1 },
        unchanged: 0,
      },
    ],
    additions: 2,
    deletions: 0,
  })
})
