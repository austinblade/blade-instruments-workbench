import { defineConfig } from "vitest/config"

// The Accounts implementation runs its own contract after composition.
export default defineConfig({
  test: {
    include: ["src/session.contract.ts"],
    testNamePattern: "passes the Agent Runtime's Contract Suite",
  },
})
