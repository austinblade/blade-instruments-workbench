import { smoke } from "@workbench/pi/smoke"
import { createProcessRunner } from "@workbench/processes-node"

import { delegation } from "./test/smoke-delegation.ts"

await smoke(createProcessRunner(), process.argv.includes("--capture"))
await delegation(createProcessRunner())
