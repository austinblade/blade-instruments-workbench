// The checks prove themselves: each rule in eslint.workbench.js and
// .dependency-cruiser.cjs is run over scripts/checks/fixtures/, a tree laid
// out like the repository, and must report its deliberately bad file with
// its own message, while the good files pass. A rule that stops biting
// fails here, not silently.

import { createRequire } from "node:module"
import { join, relative } from "node:path"

import { cruise, type IConfiguration } from "dependency-cruiser"
import { ESLint } from "eslint"
import { describe, expect, test } from "vitest"

import { workbench } from "../eslint.workbench.js"

const FIXTURES = join(import.meta.dirname, "checks", "fixtures")

// ---- ESLint -----------------------------------------------------------------

const eslint = new ESLint({
  cwd: FIXTURES,
  overrideConfigFile: true,
  overrideConfig: workbench({ root: FIXTURES }),
})

async function lint(path: string, code?: string) {
  const [result] =
    code === undefined
      ? await eslint.lintFiles([path])
      : await eslint.lintText(code, { filePath: join(FIXTURES, path) })
  return result?.messages ?? []
}

describe("eslint", () => {
  test.each([
    [
      "contexts/sessions/src/domain/imports-application.ts",
      "Domain code is pure",
    ],
    [
      "contexts/sessions/src/application/imports-other-context.ts",
      "Contexts never import each other",
    ],
    [
      "contexts/sessions/src/application/imports-adapter.ts",
      "never imports an adapter",
    ],
    ["adapters/git/src/imports-adapter.ts", "never imports another adapter"],
    [
      "packages/kernel/src/imports-host-api.ts",
      "Every edge not drawn is forbidden",
    ],
    ["packages/host-api/src/imports-context.ts", "packages/ hold contracts"],
    ["apps/web/src/imports-context.ts", "The Workbench is only a Client"],
    ["apps/web/src/imports-extension.ts", "only by an app's registry"],
    ["apps/host/src/imports-app.ts", "Apps never import each other"],
    [
      "apps/host/src/imports-host-client.ts",
      "Every edge not drawn is forbidden",
    ],
    ["apps/web/src/imports-local-host.ts", "Every edge not drawn is forbidden"],
  ])("%s: boundaries reports it", async (path, message) => {
    const messages = await lint(path)
    expect(messages).toContainEqual(
      expect.objectContaining({
        ruleId: "boundaries/dependencies",
        message: expect.stringContaining(message),
      })
    )
  })

  test.each([
    "packages/host-api/src/index.ts",
    "contexts/sessions/src/index.ts",
    "contexts/sessions/src/application/index.ts",
    "contexts/sessions/src/testing/index.ts",
    "apps/host/src/index.ts",
    "apps/host/test/world.ts",
    "apps/web/src/registry.ts",
    "apps/desktop/src/main.ts",
    "apps/web/vite.config.ts",
  ])("%s: a drawn edge passes", async (path) => {
    expect(await lint(path)).toEqual([])
  })

  test("a file over 400 lines is reported, with what to do", async () => {
    const code = Array.from(
      { length: 401 },
      (_, i) => `export const a${i} = ${i}`
    )
    const messages = await lint("packages/kernel/src/long.ts", code.join("\n"))
    expect(messages).toContainEqual(
      expect.objectContaining({
        ruleId: "workbench/max-lines",
        message: expect.stringContaining("split it along a seam"),
      })
    )
  })

  test("a function over complexity 15 is reported, with what to do", async () => {
    const cases = Array.from(
      { length: 16 },
      (_, i) => `  if (n === ${i}) return ${i}`
    )
    const code = `export function f(n: number) {\n${cases.join("\n")}\n  return -1\n}`
    const messages = await lint("packages/kernel/src/complex.ts", code)
    expect(messages).toContainEqual(
      expect.objectContaining({
        ruleId: "workbench/complexity",
        message: expect.stringContaining("smaller named function"),
      })
    )
  })

  test("an eslint-disable comment disables nothing, and is itself reported", async () => {
    const code = [
      "// eslint-disable-next-line boundaries/dependencies",
      'import { application } from "../application/index.ts"',
      "export const bad = application",
    ].join("\n")
    const messages = await lint(
      "contexts/sessions/src/domain/disabled.ts",
      code
    )
    expect(messages).toContainEqual(
      expect.objectContaining({ ruleId: "boundaries/dependencies" })
    )
    expect(messages).toContainEqual(
      expect.objectContaining({
        ruleId: null,
        message: expect.stringContaining("noInlineConfig"),
      })
    )
  })
})

// ---- dependency-cruiser -------------------------------------------------------

const config: IConfiguration = createRequire(import.meta.url)(
  "../.dependency-cruiser.cjs"
)

async function violations() {
  // The fixtures have no tsconfig paths and no node_modules to resolve in.
  const { tsConfig: _, ...options } = config.options ?? {}
  const result = await cruise(["."], {
    ...options,
    baseDir: FIXTURES,
    validate: true,
    ruleSet: { forbidden: config.forbidden },
  })
  if (typeof result.output === "string") throw new Error(result.output)
  return result.output.summary.violations.map((v) => ({
    rule: v.rule.name,
    from: relative(".", v.from),
  }))
}

describe("dependency-cruiser", async () => {
  const found = await violations()

  test.each([
    ["no-cycles", "packages/kernel/src/cycle-a.ts"],
    ["processes-start-in-one-place", "apps/host/src/spawns.ts"],
    ["electron-is-in-one-app", "apps/host/src/imports-electron.ts"],
    ["pi-is-in-one-package", "adapters/git/src/imports-pi.ts"],
    ["only-the-host-composes-pi", "apps/desktop/src/imports-pi-adapter.ts"],
    ["workbench-has-no-node", "apps/web/src/imports-node.ts"],
    ["workbench-is-only-a-client", "apps/web/src/imports-context.ts"],
    [
      "contexts-never-import-each-other",
      "contexts/sessions/src/application/imports-other-context.ts",
    ],
    [
      "contexts-never-import-adapters",
      "contexts/sessions/src/application/imports-adapter.ts",
    ],
    ["contexts-do-no-io", "contexts/sessions/src/domain/does-io.ts"],
    ["packages-through-their-exports", "apps/host/src/deep-import.ts"],
  ])("%s reports %s", (rule, from) => {
    expect(found).toContainEqual({ rule, from })
  })

  test("every rule is proven here", () => {
    const proven = new Set(found.map((v) => v.rule))
    for (const rule of config.forbidden ?? [])
      expect(proven).toContain(rule.name)
  })

  test("the good files break no rule but the exports one", () => {
    // They import across packages by relative path, because the fixtures
    // have no node_modules to link packages by name in.
    const bad = /\/(imports-|does-io|spawns|deep-import|cycle-)/
    const others = found.filter(
      (v) => !bad.test(v.from) && v.rule !== "packages-through-their-exports"
    )
    expect(others).toEqual([])
  })
})
