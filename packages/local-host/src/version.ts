import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

/** This repository, when the workbench runs from source. */
const REPO = fileURLToPath(new URL("../../..", import.meta.url))

/** What a Host runs: its own source, what it composes, and their versions. */
const SOURCES = [
  "apps/host/src",
  "contexts",
  "packages",
  "adapters",
  "extensions",
  "pnpm-lock.yaml",
]
const SKIPPED = new Set(["node_modules", "dist", "test", "fixtures"])
const isTest = (name: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(name)

function* files(root: string, path: string): Generator<string> {
  let stat
  try {
    stat = statSync(join(root, path))
  } catch {
    return
  }
  if (stat.isFile()) return yield path
  for (const entry of readdirSync(join(root, path)).sort()) {
    if (SKIPPED.has(entry) || entry.startsWith(".") || isTest(entry)) continue
    yield* files(root, `${path}/${entry}`)
  }
}

/**
 * The Version (apps/host/CONTEXT.md) of the workbench running from source:
 * a fingerprint of the code a Host runs, so any change to it is a new
 * Version and Desktop never adopts a Host running older code. A packaged
 * build says its own instead.
 */
export function codeVersion(root = REPO) {
  const hash = createHash("sha256")
  for (const source of SOURCES)
    for (const file of files(root, source))
      hash
        .update(file)
        .update("\0")
        .update(readFileSync(join(root, file)))
  return `source+${hash.digest("hex").slice(0, 12)}`
}
