/**
 * Open a Model Provider's page for the person, in a new tab. Only an
 * http(s) address is ever opened, whatever the Host sent. Desktop opens it
 * in the person's own browser, where they are signed in to the provider
 * (apps/desktop/src/lockdown.ts).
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
