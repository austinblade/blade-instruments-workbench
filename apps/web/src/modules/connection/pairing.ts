import { HostClient, webSocketTransport } from "@workbench/host-client"

const KEY = "workbench.pairing"
const API_PATH = "/api/host"

/**
 * The Pairing token for the Host this page came from: from `#token=` the
 * first time (and taken out of the address bar), then from this origin's
 * storage, so a reload stays paired.
 */
export function pairingToken() {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get("token")
  if (fromHash) {
    localStorage.setItem(KEY, fromHash)
    history.replaceState(history.state, "", location.pathname + location.search)
    return fromHash
  }
  return localStorage.getItem(KEY) ?? ""
}

/** A Client of the Host that served this page. */
export function clientOfThisHost() {
  const token = pairingToken()
  const scheme = location.protocol === "https:" ? "wss" : "ws"
  return new HostClient(
    webSocketTransport(
      () =>
        `${scheme}://${location.host}${API_PATH}?token=${encodeURIComponent(token)}`
    )
  )
}
