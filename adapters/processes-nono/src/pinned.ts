// The nono the Host runs Agents under, pinned like pi (adr/0016): one
// version, each build's checksum from its release's SHA256SUMS.txt.
import { existsSync } from "node:fs"
import { join } from "node:path"

export const NONO_VERSION = "0.84.0"

/** Each build the workbench runs on, by Node's platform and arch. */
export const NONO_BUILDS: Record<string, { target: string; sha256: string }> = {
  "darwin-arm64": {
    target: "aarch64-apple-darwin",
    sha256: "7979b3eeb3d3c13338e55ddeb05a2a9208cd637567c4bc16be28c377cdc5527a",
  },
  "linux-x64": {
    target: "x86_64-unknown-linux-gnu",
    sha256: "2d113ca50d83caf8c8ce3e04a7cc563c5a7e27056f591eaf44dc0d555baf7b85",
  },
  "linux-arm64": {
    target: "aarch64-unknown-linux-gnu",
    sha256: "537361bf7d6d442e393f7879c7dd0867a451141a0f7523857c5da068fe7a5d11",
  },
}

/**
 * nono's licence (Apache-2.0) at the pinned tag, which ships beside it:
 * its release archives carry none.
 */
export const NONO_LICENSE = {
  url: `https://raw.githubusercontent.com/nolabs-ai/nono/v${NONO_VERSION}/LICENSE`,
  sha256: "7310e9389f298b89bb2f90ac4b6081ed5b6a1c4a7b8547df5d52966a57cb0929",
}

/** This machine's build, if the workbench pins one for it. */
export function nonoBuild(platform = process.platform, arch = process.arch) {
  return NONO_BUILDS[`${platform}-${arch}`]
}

/**
 * Where `pnpm nono` puts the pinned nono from source: beside the repo's
 * installed packages, never in its tracked files.
 */
export const NONO_FOLDER = join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "node_modules",
  ".nono",
  `v${NONO_VERSION}`
)

/**
 * The pinned nono's absolute path: `WORKBENCH_NONO` if set (Desktop's, in
 * its resources), or else where `pnpm nono` fetched it. Undefined if it
 * isn't there: then nono can't run here.
 */
export function pinnedNono(env = process.env): string | undefined {
  const path = env.WORKBENCH_NONO ?? join(NONO_FOLDER, "nono")
  return existsSync(path) ? path : undefined
}
