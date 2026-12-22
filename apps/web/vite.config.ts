import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import viteReact from "@vitejs/plugin-react"
import { readFileSync } from "node:fs"
import { defineConfig, type Plugin } from "vite"

import {
  readHostRecord,
  readPairingToken,
  stateDirFrom,
} from "@workbench/local-host"

// SPA mode (adr/0002): one prerendered shell, dist/client/index.html,
// rendered on the client and served by the Host. No server functions and no
// server routes: the Host is the server. Build from this directory: Start's
// prerender re-resolves the config from the cwd.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  // The Workbench's version: the repository's, which Desktop's matches.
  define: { __WORKBENCH_VERSION__: JSON.stringify(workbenchVersion()) },
  plugins: [
    tailwindcss(),
    tanstackStart({
      spa: { enabled: true, prerender: { outputPath: "/index.html" } },
    }),
    viteReact(),
    hostApiProxy(),
  ],
})

/**
 * `pnpm dev` only: the Host API through the dev server, to the Host running
 * on the State Dir (`pnpm host`, or Desktop's). The Host accepts only its
 * own origin (adr/0001), so the proxy speaks as that origin. The dev server
 * listens on loopback only, and checks the Host header itself.
 */
function hostApiProxy(): Plugin {
  return {
    name: "workbench:host-api-proxy",
    // Not `vite preview`, which the build's prerender runs.
    apply: (_, { command, isPreview }) => command === "serve" && !isPreview,
    config() {
      const stateDir = stateDirFrom()
      const host = readHostRecord(stateDir)
      if (!host)
        throw new Error(
          `No Host is running on ${stateDir}. Start one first: pnpm host`
        )
      return {
        server: {
          host: "127.0.0.1",
          proxy: {
            "/api/host": {
              target: host.origin,
              ws: true,
              changeOrigin: true,
              configure: (proxy) =>
                proxy.on("proxyReqWs", (request) =>
                  request.setHeader("origin", host.origin)
                ),
            },
          },
        },
      }
    },
    configureServer(server) {
      const printUrls = server.printUrls.bind(server)
      server.printUrls = () => {
        printUrls()
        const token = readPairingToken(stateDirFrom())
        const url = server.resolvedUrls?.local[0]
        if (url && token)
          server.config.logger.info(
            `  Workbench, paired: ${url}#token=${token}`
          )
      }
    },
  }
}

function workbenchVersion(): string {
  const root = new URL("../../package.json", import.meta.url)
  return (JSON.parse(readFileSync(root, "utf8")) as { version: string }).version
}
