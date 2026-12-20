import { smoke } from "@workbench/pi/smoke"
import { createProcessRunner } from "@workbench/processes-node"

await smoke(createProcessRunner(), process.argv.includes("--capture"))
