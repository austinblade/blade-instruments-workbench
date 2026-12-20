import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// SPA mode (adr/0002): one prerendered shell, dist/client/index.html,
// rendered on the client and served by the Host. No server functions and no
// server routes: the Host is the server. Build from this directory: Start's
// prerender re-resolves the config from the cwd.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart({
      spa: { enabled: true, prerender: { outputPath: "/index.html" } },
    }),
    viteReact(),
  ],
})
