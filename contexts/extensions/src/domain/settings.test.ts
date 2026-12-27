import { describe, expect, it } from "vitest"

import { projectFolder, SettingRefusal } from "./settings.ts"

describe("projectFolder", () => {
  it("keeps a relative folder, tidied", () => {
    expect(projectFolder(" ./design/mocks/ ")).toBe("design/mocks")
    expect(projectFolder(".agents\\designs")).toBe(".agents/designs")
  })

  it.each([
    "../elsewhere",
    "design/../../x",
    "/tmp/x",
    "C:/x",
    ".git/x",
    "",
    " . ",
  ])("refuses %j", (value) => {
    expect(() => projectFolder(value)).toThrow(SettingRefusal)
  })
})
