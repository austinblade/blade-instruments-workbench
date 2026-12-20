/**
 * Open a Model Provider's page for the person, in a new tab. Only an
 * http(s) address is ever opened, whatever the Host sent.
 *
 * In Desktop, the Desktop Bridge should open it in the person's own browser,
 * where they are signed in to the provider; the bridge has no call for that
 * yet (packages/desktop-bridge), so Desktop gets the same new window.
 */
export function openPage(url: string) {
  let address: URL
  try {
    address = new URL(url)
  } catch {
    return
  }
  if (address.protocol !== "https:" && address.protocol !== "http:") return
  window.open(address.href, "_blank", "noopener,noreferrer")
}
