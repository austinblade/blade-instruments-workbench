import tailwindcss from "@tailwindcss/vite"
import viteReact from "@vitejs/plugin-react"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig } from "vitest/config"

/*
 * Three projects (adr/0006):
 *   - unit: `*.test.ts` beside the code, in Node;
 *   - host: the `@host` Scenarios, against the composed Host, in Node;
 *   - web: the `@web` Scenarios and the Workbench's own tests, in Chromium
 *     through Vitest's browser mode, with the app's styles.
 * scripts/test.mjs runs them all and counts the Scenarios.
 */
const WORKSPACE = "{apps,contexts,packages,adapters,extensions}"

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: [`${WORKSPACE}/*/src/**/*.test.ts`, "scripts/**/*.test.ts"],
          exclude: ["apps/web/**", "**/node_modules/**"],
        },
      },
      {
        test: {
          name: "host",
          environment: "node",
          include: ["apps/host/test/**/*.spec.ts"],
        },
      },
      {
        resolve: { alias: { "@": `${import.meta.dirname}/apps/web/src` } },
        plugins: [tailwindcss(), viteReact()],
        test: {
          name: "web",
          include: [
            "apps/web/test/**/*.spec.{ts,tsx}",
            "apps/web/src/**/*.test.{ts,tsx}",
          ],
          setupFiles: ["apps/web/test/setup.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
            viewport: { width: 1280, height: 800 },
            // Scenario titles are long; their screenshots' names would be too.
            screenshotFailures: false,
          },
        },
      },
    ],
  },
})
