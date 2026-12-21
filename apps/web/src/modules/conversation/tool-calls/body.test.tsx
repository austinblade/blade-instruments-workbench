import type { ToolCallItem } from "@workbench/host-api"
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

import { ToolCallBody } from "./body"

const edit = (patch: string): ToolCallItem => ({
  kind: "tool_call",
  id: "t1",
  name: "edit",
  tool: "change",
  target: "src/export.ts",
  change: { path: "src/export.ts", patch },
  state: "done",
})

test("a change counts the unchanged lines it doesn't hold, above and between its hunks", async () => {
  const screen = await render(
    <ToolCallBody
      call={edit("@@ -12,1 +12,1 @@\n-a\n+b\n@@ -20,1 +20,1 @@\n-c\n+d")}
    />
  )
  await expect.element(screen.getByText("⋯ 11 unchanged lines")).toBeVisible()
  await expect.element(screen.getByText("⋯ 7 unchanged lines")).toBeVisible()
})

test("a change from the file's first line counts nothing above it", async () => {
  const screen = await render(
    <ToolCallBody call={edit("@@ -1,1 +1,1 @@\n-a\n+b")} />
  )
  await expect.element(screen.getByText("b")).toBeVisible()
  expect(screen.container.textContent).not.toContain("unchanged")
})
