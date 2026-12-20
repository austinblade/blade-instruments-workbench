import { expect, test } from "vitest"

import { layers } from "./index.ts"

test("the entry point reaches the application, and it the domain", () => {
  expect(layers).toEqual(["domain", "application"])
})
