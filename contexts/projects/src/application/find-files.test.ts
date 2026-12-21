import { expect, test } from "vitest"

import { findFiles } from "./find-files.ts"
import type { ProjectFolder } from "./ports/index.ts"

test("a Project's files are found in its own folder, best first", async () => {
  const asked: string[] = []
  const folder: ProjectFolder = {
    files: async (project) => {
      asked.push(project)
      return ["src/cli.ts", "docs/exporting.md", "src/export.ts"]
    },
  }
  expect(await findFiles(folder, "/home/me/tally", "exp")).toEqual([
    "src/export.ts",
    "docs/exporting.md",
  ])
  expect(asked).toEqual(["/home/me/tally"])
})
