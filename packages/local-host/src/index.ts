// The local Host as this machine finds it: its State Dir, Host Record,
// Pairing, Claim and Version. The Host writes them; Desktop and the dev
// server read them. One copy, so the two sides can't disagree.
export {
  clearHostRecord,
  isToken,
  pairedUrl,
  pairingToken,
  readHostRecord,
  readPairingToken,
  stateDirFrom,
  writeHostRecord,
  type HostRecord,
} from "./state-dir.ts"
export { claimStateDir } from "./claim.ts"
export { codeVersion } from "./version.ts"
