import { spawn, type ChildProcess } from "node:child_process"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"

// The Host's entry point, run as a file rather than imported: Desktop is
// outside the Host (adr/0002), and apps never import each other.
const HOST_ENTRY = fileURLToPath(
  new URL("../../host/src/main.ts", import.meta.url)
)

export type StartedHost = {
  origin: string
  /** The Workbench's address on it, paired: what a window loads. */
  workbench: string
  process: ChildProcess
}

/**
 * Start a Host on Electron's own binary (ELECTRON_RUN_AS_NODE), so no Node
 * need be installed and a Finder launch's PATH doesn't matter, and wait for
 * the line that says where it listens.
 *
 * Phase 1: Desktop starts its own Host and stops it on quit. Adopting a
 * running Host, and outliving Desktop, arrive with the first Feature.
 */
export function startHost(): Promise<StartedHost> {
  const child = spawn(process.execPath, [HOST_ENTRY], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      WORKBENCH_HOST_PORT: "0",
    },
    stdio: ["ignore", "pipe", "inherit"],
  })
  return new Promise((resolve, reject) => {
    const lines = createInterface({ input: child.stdout! })
    lines.once("line", (line) => {
      const { listening, workbench } = JSON.parse(line) as {
        listening: string
        workbench: string
      }
      lines.on("line", (more) => console.log(`[host] ${more}`))
      resolve({ origin: new URL(listening).origin, workbench, process: child })
    })
    child.once("error", reject)
    child.once("exit", (code) =>
      reject(new Error(`the Host exited before listening (${code})`))
    )
  })
}
