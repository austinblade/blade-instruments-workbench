import { expect, it } from "vitest"

import { resolveRelativeLink } from "./links.ts"

it("gives a document one path, however it is linked", () => {
  expect(resolveRelativeLink("docs/plan.md", "./notes.md#top")).toBe(
    "docs/notes.md"
  )
  expect(resolveRelativeLink("docs/adr/one.md", "../plan.md")).toBe(
    "docs/plan.md"
  )
})

it("leaves a path out of the Project for the Host to refuse", () => {
  expect(resolveRelativeLink("plan.md", "../../secret.md")).toBe(
    "../../secret.md"
  )
})

it("follows only documents the Viewer can show", () => {
  expect(resolveRelativeLink("plan.md", "https://example.com/a.md")).toBeNull()
  expect(resolveRelativeLink("plan.md", "main.ts")).toBeNull()
})
