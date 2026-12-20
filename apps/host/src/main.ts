// The Host's entry point. Runs as TypeScript source on Node 24, or on
// Electron's binary with ELECTRON_RUN_AS_NODE=1 (adr/0002).
//
//   WORKBENCH_HOST_PORT  the port on 127.0.0.1; 0 (the default) takes a free one
//   WORKBENCH_WEB_DIR    the built Workbench; apps/web/dist/client by default
//
// Prints one JSON line, {"listening":"http://127.0.0.1:<port>"}, once it is
// serving, so whoever started it knows where.
import type { AddressInfo } from "node:net"
import { fileURLToPath } from "node:url"

import { createHostServer } from "./server.ts"

const webDir =
  process.env.WORKBENCH_WEB_DIR ??
  fileURLToPath(new URL("../../web/dist/client", import.meta.url))
const port = Number(process.env.WORKBENCH_HOST_PORT ?? 0)

const server = createHostServer({ webDir })
server.listen(port, "127.0.0.1", () => {
  const { port } = server.address() as AddressInfo
  console.log(JSON.stringify({ listening: `http://127.0.0.1:${port}` }))
})

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => server.close(() => process.exit(0)))
