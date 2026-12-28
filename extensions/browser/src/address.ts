/*
 * Addresses, as a person or an Agent writes them, and the sites they are
 * on. Shared by the address field and the Host Part.
 */

const LOCAL =
  /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\]|[^/:]+\.(localhost|local))(:\d+)?([/?#]|$)/i

/**
 * What was typed as an http(s) address, or undefined for anything that
 * isn't one. With no scheme, a local address is http (a dev server has no
 * certificate) and anything else https.
 */
export function toAddress(typed: string): string | undefined {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return undefined
  const schemed = /^[a-z][\w+.-]*:\/\//i.test(text)
  if (schemed && !/^https?:\/\//i.test(text)) return undefined
  // `mailto:x` has a scheme too; `localhost:3000` has a port, which is digits.
  if (!schemed && /^[a-z][\w+.-]*:(?!\d)/i.test(text)) return undefined
  const full = schemed
    ? text
    : `${LOCAL.test(text) ? "http" : "https"}://${text}`
  try {
    const url = new URL(full)
    return url.hostname ? url.href : undefined
  } catch {
    return undefined
  }
}

/** Whether `site`, an origin, is this machine's own: what I am building. */
export function isLoopback(site: string) {
  try {
    const { hostname } = new URL(site)
    return (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname === "[::1]" ||
      /^127\.\d+\.\d+\.\d+$/.test(hostname)
    )
  } catch {
    return false
  }
}

/** A site as a Question names it: its host, and its scheme if it's not https. */
export function siteName(site: string) {
  try {
    const { protocol, host } = new URL(site)
    return protocol === "https:" ? host : `${protocol}//${host}`
  } catch {
    return site
  }
}
