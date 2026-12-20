import { expect, test } from "vitest"

import { placeholder } from "./index.ts"

test("the package is wired to its entry point", () => {
  expect(placeholder).toBe("@workbench/processes-node")
})
