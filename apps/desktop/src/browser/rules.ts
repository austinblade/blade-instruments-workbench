/*
 * What a Page of the Browser may load (adr/0015): the web, and never the
 * Host. Pages are the least trusted thing Desktop shows.
 */

/** An address a Page may be opened on. */
export const isWebUrl = (url: unknown): url is string =>
  typeof url === "string" && /^https?:\/\//i.test(url) && URL.canParse(url)

/** The names this machine answers to on its loopback interface. */
const HERE =
  /^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1?\]|\[::ffff:7f[0-9a-f]{2}:[0-9a-f]+\])$/i

/** Whether `url` is the Host's at `origin`, by whatever name of this machine. */
export function reachesHost(url: string, origin: string) {
  if (!URL.canParse(url)) return false
  const { hostname, port } = new URL(url)
  return port === new URL(origin).port && HERE.test(hostname)
}

/** Whether a Page may make a request to `url`: `page` if it is its own. */
export function mayRequest(url: string, origin: string, page: boolean) {
  if (reachesHost(url, origin)) return false
  return page ? isWebUrl(url) : /^(https?|wss?|data|blob):/i.test(url)
}
