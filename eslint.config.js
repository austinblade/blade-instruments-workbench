// @ts-check
import { defineConfig, globalIgnores } from "eslint/config"

import { workbench } from "./eslint.workbench.js"

// apps/web has its own config, which adds Blade Instruments UI's standards;
// ESLint uses the config nearest each file.
export default defineConfig([
  globalIgnores([
    "**/dist/**",
    "**/release/**",
    "**/.output/**",
    "**/.tanstack/**",
    ".vitest/**",
    "spikes/**",
    // Deliberately bad code, linted only by scripts/checks.test.ts.
    "scripts/checks/fixtures/**",
  ]),
  ...workbench({ root: import.meta.dirname }),
])
