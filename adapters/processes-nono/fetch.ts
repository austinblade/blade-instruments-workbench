// `pnpm nono`: fetch the pinned nono for this machine, check it against the
// checksum the workbench pins, and put it where the Host looks from source
// (pinned.ts). Fetches nothing if it is already there.
//
// `--to <folder>` then copies it, with its licence, into `folder`: how
// Desktop's packaging ships it in the app (apps/desktop/scripts/package.ts).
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
import { parseArgs } from "node:util"

import {
  NONO_FOLDER,
  NONO_LICENSE,
  NONO_VERSION,
  nonoBuild,
} from "./src/pinned.ts"

const build = nonoBuild()
if (!build) {
  console.error(
    `No nono is pinned for ${process.platform}-${process.arch}: Agents will run unsandboxed.`
  )
  process.exit(0)
}
const { to } = parseArgs({ options: { to: { type: "string" } } }).values
const target = join(NONO_FOLDER, "nono")
if (existsSync(target)) console.log(`nono v${NONO_VERSION} is at ${target}`)
else await fetchPinned(build)
const license = join(NONO_FOLDER, "LICENSE")
if (!existsSync(license)) writeFileSync(license, await pinned(NONO_LICENSE))
if (to) {
  mkdirSync(to, { recursive: true })
  for (const file of readdirSync(NONO_FOLDER))
    copyFileSync(join(NONO_FOLDER, file), join(to, file))
  chmodSync(join(to, "nono"), 0o755)
  console.log(`Copied nono v${NONO_VERSION} to ${to}`)
}

async function fetchPinned(build: { target: string; sha256: string }) {
  const name = `nono-v${NONO_VERSION}-${build.target}.tar.gz`
  const url = `https://github.com/nolabs-ai/nono/releases/download/v${NONO_VERSION}/${name}`
  const archive = await pinned({ url, sha256: build.sha256 })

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
    console.log(`nono v${NONO_VERSION} is at ${target}`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** What `url` serves, if its checksum is the pinned one. */
async function pinned({ url, sha256 }: { url: string; sha256: string }) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Couldn't fetch ${url}: ${response.status}`)
  const body = Buffer.from(await response.arrayBuffer())
  const sum = createHash("sha256").update(body).digest("hex")
  if (sum !== sha256)
    throw new Error(`${url}'s checksum is ${sum}, not the pinned ${sha256}`)
  return body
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
