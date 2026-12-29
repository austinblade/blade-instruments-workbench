import type { SandboxSite } from "@workbench/host-api"

/*
 * The Sites an Agent reaches (adr/0017), as an Agent Runtime names them for
 * each Session's Agent when it starts it.
 */

const THIS_MACHINE = new Set(["localhost", "127.0.0.1", "[::1]", "::1"])

/**
 * Where a local model at `baseUrl` is reached: this machine on its port, or
 * the host it names elsewhere. Undefined when `baseUrl` isn't a URL.
 */
export function localModelSite(baseUrl: string): SandboxSite | undefined {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    return undefined
  }
  const port = Number(url.port) || (url.protocol === "https:" ? 443 : 80)
  const host = THIS_MACHINE.has(url.hostname) ? "localhost" : url.hostname
  return { host, port, for: "Local model" }
}
