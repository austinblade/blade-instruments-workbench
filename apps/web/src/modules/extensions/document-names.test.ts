import { expect, test } from "vitest"

import { documentNames } from "./document-names"

test("a document is called by its file's name", () => {
  expect(documentNames(["docs/plan.md", "report.html"])).toEqual([
    "plan.md",
    "report.html",
  ])
})

test("files with one name add as many folders as tell them apart", () => {
  expect(
    documentNames([
      "CONTEXT.md",
      "apps/web/CONTEXT.md",
      "contexts/web/CONTEXT.md",
    ])
  ).toEqual(["CONTEXT.md", "CONTEXT.md apps/web", "CONTEXT.md contexts/web"])
})
