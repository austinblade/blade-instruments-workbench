// A process that replays captured pi RPC records. Run as `node main.ts`,
// with the arguments and environment the adapter gives pi.
import { randomUUID } from "node:crypto"

import { LineSplitter, frame } from "../jsonl.ts"
import type { Rec } from "./fixtures.ts"
import { replay } from "./replay.ts"
import { claim, recordLaunch } from "./script.ts"

const agentDir = process.env.PI_CODING_AGENT_DIR
if (!agentDir) {
  process.stderr.write("stand-in pi: PI_CODING_AGENT_DIR is not set\n")
  process.exit(2)
}
recordLaunch(agentDir, {
  argv: process.argv.slice(2),
  cwd: process.cwd(),
  env: process.env as Record<string, string>,
})
const reply = replay(randomUUID(), () => claim(agentDir))
const lines = new LineSplitter()
let writing = Promise.resolve()
process.stdin.on("data", (chunk: Buffer) => {
  for (const line of lines.push(chunk)) {
    if (!line.trim()) continue
    const records = reply(JSON.parse(line) as Rec)
    writing = writing.then(async () => {
      for (const record of records) {
        process.stdout.write(frame(record))
        await new Promise((next) => setImmediate(next))
      }
    })
  }
})
// pi's orderly shutdown: stdin closing ends it (adr/0008).
process.stdin.on("end", () => void writing.then(() => process.exit(0)))
