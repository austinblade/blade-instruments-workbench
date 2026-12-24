import { expect, test } from "vitest"

import { keptContext } from "./kept-context.ts"

const kept = {
  prompts: ["Never touch migrations", "Now add --csv"],
  summarised: 3,
  summaries: ["Ported the parser."],
  read: ["src/cli/output.ts"],
  changed: ["src/cli/flags.ts"],
}

test("the context quotes every Prompt kept, in order, and the gap", () => {
  const context = keptContext(kept, "Added --json.")
  const first = context.indexOf("<prompt>\nNever touch migrations\n</prompt>")
  const gap = context.indexOf("3 Prompts after the first")
  const second = context.indexOf("<prompt>\nNow add --csv\n</prompt>")
  expect(first).toBeGreaterThan(-1)
  expect(gap).toBeGreaterThan(first)
  expect(second).toBeGreaterThan(gap)
})

test("the new summary follows the earlier ones, unchanged", () => {
  const context = keptContext(kept, "Added --json.")
  expect(context.indexOf("Ported the parser.")).toBeLessThan(
    context.indexOf("Added --json.")
  )
  expect(context).toMatch(/### Part 2 \(latest\)\n\nAdded --json\./)
})

test("the files read and changed are listed", () => {
  const context = keptContext(kept, "Added --json.")
  expect(context).toContain("Read:\n- src/cli/output.ts")
  expect(context).toContain("Changed:\n- src/cli/flags.ts")
})
