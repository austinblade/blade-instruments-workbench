// `pnpm nono`: fetch the pinned nono for this machine, check it against the
// checksum the workbench pins, and put it where the Host looks from source
// (pinned.ts). Does nothing if it is already there.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { NONO_FOLDER, NONO_VERSION, nonoBuild } from "./src/pinned.ts"

const build = nonoBuild()
if (!build) {
  console.error(
    `No nono is pinned for ${process.platform}-${process.arch}: Agents will run unsandboxed.`
  )
  process.exit(0)
}
const target = join(NONO_FOLDER, "nono")
if (existsSync(target)) {
  console.log(`nono v${NONO_VERSION} is at ${target}`)
  process.exit(0)
}

const name = `nono-v${NONO_VERSION}-${build.target}.tar.gz`
const url = `https://github.com/nolabs-ai/nono/releases/download/v${NONO_VERSION}/${name}`
const response = await fetch(url)
if (!response.ok) throw new Error(`Couldn't fetch ${url}: ${response.status}`)
const archive = Buffer.from(await response.arrayBuffer())
const sum = createHash("sha256").update(archive).digest("hex")
if (sum !== build.sha256)
  throw new Error(
    `${name}'s checksum is ${sum}, not the pinned ${build.sha256}`
  )

// The archive is unpacked in an empty folder of its own.
const work = mkdtempSync(join(tmpdir(), "workbench-nono-"))
try {
  const tarball = join(work, name)
  const unpacked = join(work, "x")
  mkdirSync(unpacked)
  writeFileSync(tarball, archive)
  execFileSync("tar", ["-xzf", tarball, "-C", unpacked])
  const found = find(unpacked, (file) => file.endsWith("/nono"))
  if (!found) throw new Error(`${name} has no nono in it`)
  mkdirSync(NONO_FOLDER, { recursive: true })
  copyFileSync(found, target)
  chmodSync(target, 0o755)
  const license = find(unpacked, (file) => /\/LICENSE[^/]*$/.test(file))
  if (license) copyFileSync(license, join(NONO_FOLDER, "LICENSE"))
  console.log(`nono v${NONO_VERSION} is at ${target}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}

/** The first file under `folder` that `matches`. */
function find(
  folder: string,
  matches: (file: string) => boolean
): string | undefined {
  for (const entry of readdirSync(folder)) {
    const path = join(folder, entry)
    if (statSync(path).isDirectory()) {
      const inside = find(path, matches)
      if (inside) return inside
    } else if (matches(path)) return path
  }
  return undefined
}
