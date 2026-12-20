import { expect, test } from "vitest"

import { BRIDGE_GLOBAL } from "./index.ts"

test("the bridge has one global name", () => {
  expect(BRIDGE_GLOBAL).toBe("desktopBridge")
})
