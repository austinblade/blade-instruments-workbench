// @ts-check
import { resolve } from "node:path"

import { defineConfig, globalIgnores } from "eslint/config"

import { workbench } from "../../eslint.workbench.js"
import { bladeInstruments } from "./eslint.blade-instruments.js"

// The workbench's architecture, plus Blade Instruments UI's standards
// (adr/0007), which its registry installed as eslint.blade-instruments.js.
export default defineConfig([
  globalIgnores(["dist/**", ".tanstack/**", "src/routeTree.gen.ts"]),
  ...workbench({ root: resolve(import.meta.dirname, "../..") }),
  ...bladeInstruments,
  {
    // Blade Instruments UI's components and helpers: installed by shadcn,
    // never edited here (adr/0007). They answer to their own repo's checks,
    // so ours don't hold them to size or style.
    files: [
      "src/components/ui/**",
      "src/lib/utils.ts",
      "src/lib/diff.ts",
      "src/lib/highlight.ts",
      "src/lib/syntax-theme.ts",
      "eslint.blade-instruments.js",
    ],
    rules: {
      "workbench/max-lines": "off",
      "workbench/complexity": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
])
