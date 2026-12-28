import type { SessionSandbox } from "@workbench/host-api"

import { useSessions } from "@/modules/connection"

/** Whether a Session's Agent is sandboxed, and to what, as its Host says. */
export function useSandbox(sessionId: string): SessionSandbox | undefined {
  return useSessions().find((s) => s.id === sessionId)?.sandbox
}

/** A folder's own name: its path's last part. */
export const nameOf = (path: string) =>
  path.replace(/\/+$/, "").split("/").at(-1) ?? path
