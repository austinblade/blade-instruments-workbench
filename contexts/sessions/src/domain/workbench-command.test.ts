import { describe, expect, it } from "vitest"

import { workbenchCommand } from "./workbench-command.ts"

describe("workbenchCommand", () => {
  it("reads /compact, alone or with instructions", () => {
    expect(workbenchCommand("/compact")).toEqual({ name: "compact" })
    expect(workbenchCommand("  /compact  ")).toEqual({ name: "compact" })
    expect(workbenchCommand("/compact keep the API\nand the CLI")).toEqual({
      name: "compact",
      instructions: "keep the API\nand the CLI",
    })
  })

  it("isn't a Prompt that only starts like one", () => {
    expect(workbenchCommand("/compactness")).toBeUndefined()
    expect(workbenchCommand("/tdd add a flag")).toBeUndefined()
    expect(workbenchCommand("please /compact")).toBeUndefined()
  })
})
