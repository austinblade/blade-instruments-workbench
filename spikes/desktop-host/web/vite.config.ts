import { defineConfig } from "vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"

// SPA mode: one prerendered shell (dist/client/index.html), rendered on the
// client. No server functions, no server routes — the Host is the server.
// The root route renders INTO that shell, so it must not depend on the
// location (see routes/__root.tsx), or "/" hydrates with a mismatch.
export default defineConfig({
  plugins: [
    tanstackStart({
      spa: { enabled: true, prerender: { outputPath: "/index.html" } },
    }),
    viteReact(),
  ],
})
