/**
 * The document a link in the one at `currentPath` leads to, or null if it
 * leads anywhere else. Dots are resolved, so a document has one path, and
 * one Tab, however it is linked.
 */
export function resolveRelativeLink(
  currentPath: string,
  href: string
): string | null {
  if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(href)) return null
  let clean: string
  try {
    clean = decodeURIComponent(href.split(/[?#]/, 1)[0] ?? "")
  } catch {
    return null
  }
  if (!/\.(md|markdown|html|htm)$/i.test(clean)) return null
  if (clean.startsWith("/")) return clean
  const parts = currentPath.split("/").slice(0, -1)
  for (const segment of clean.split("/")) {
    if (!segment || segment === ".") continue
    // Past the Project's own folder, the dots stay for the Host to refuse.
    if (segment === ".." && parts.length && parts.at(-1) !== "..") parts.pop()
    else parts.push(segment)
  }
  return parts.join("/")
}
