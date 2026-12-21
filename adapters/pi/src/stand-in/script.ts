import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

/*
 * How a test scripts the stand-in pi, which runs as its own process: what
 * its model will do next, queued as files in its agent dir. It is the
 * stand-in's model, so it is read where a real pi would read its model's
 * reply: once per Prompt.
 */

export type Script =
  /** A reply, after thinking `think` if it says to. */
  | { reply: string; think?: string }
  | { keepWorking: true }
  /** A tool asks the person to choose; the model then says the answer. */
  | { ask: { title: string; options: string[] } }

/** How a stand-in was started, as it saw it. */
export type Launch = {
  argv: string[]
  cwd: string
  env: Record<string, string>
}

const folder = (agentDir: string) => join(agentDir, "stand-in")
const queue = (agentDir: string) => join(folder(agentDir), "queue")

let queued = 0

/** Queue what the stand-in's model does for the next Prompt, in any Session. */
export function enqueue(agentDir: string, script: Script) {
  mkdirSync(queue(agentDir), { recursive: true })
  const name = `${Date.now().toString().padStart(15, "0")}-${String(++queued).padStart(6, "0")}.json`
  writeFileSync(join(queue(agentDir), `${name}.tmp`), JSON.stringify(script))
  renameSync(join(queue(agentDir), `${name}.tmp`), join(queue(agentDir), name))
}

/** Take the next queued Script, if there is one; renaming claims it. */
export function claim(agentDir: string): Script | undefined {
  let names: string[]
  try {
    names = readdirSync(queue(agentDir))
      .filter((n) => n.endsWith(".json"))
      .sort()
  } catch {
    return undefined
  }
  for (const name of names) {
    const claimed = join(queue(agentDir), `${name}.${process.pid}.claimed`)
    try {
      renameSync(join(queue(agentDir), name), claimed)
    } catch {
      continue // another stand-in took it
    }
    return JSON.parse(readFileSync(claimed, "utf8")) as Script
  }
  return undefined
}

export function recordLaunch(agentDir: string, launch: Launch) {
  mkdirSync(folder(agentDir), { recursive: true })
  appendFileSync(
    join(folder(agentDir), "launches.jsonl"),
    `${JSON.stringify(launch)}\n`
  )
}

export function launches(agentDir: string): Launch[] {
  try {
    return readFileSync(join(folder(agentDir), "launches.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Launch)
  } catch {
    return []
  }
}
