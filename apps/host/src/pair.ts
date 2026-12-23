// `pnpm pair`: the paired URL of the Host running on this State Dir
// (`WORKBENCH_STATE_DIR`, as for the Host), to open the Workbench in a
// browser. The Host never prints its Pairing token; this does, only when
// asked.
import { pairedUrl, stateDirFrom } from "@workbench/local-host"

const stateDir = stateDirFrom()
const url = pairedUrl(stateDir)
if (url) console.log(url)
else {
  console.error(`No Host is running on ${stateDir}. Start one with pnpm host.`)
  process.exitCode = 1
}
