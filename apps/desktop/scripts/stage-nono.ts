// The pinned nono, staged for the app's resources (adr/0016): fetched and
// checksum-checked by `pnpm nono`, with its licence, then checked here.
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

/** Stage the pinned nono and its licence in `folder`, from the checkout at `root`. */
export function stageNono(root: string, folder: string) {
  execFileSync("pnpm", ["nono", "--to", folder], {
    cwd: root,
    stdio: "inherit",
  })
  assertNono(join(folder, "nono"))
}

/**
 * That the app ships nono for its arch, which runs: without it the
 * installed app would run its Agents unsandboxed, and say so only in the
 * Workbench.
 */
function assertNono(nono: string) {
  if (!existsSync(nono))
    throw new Error(
      `No nono to ship: \`pnpm nono\` pins none for ${process.platform}-${process.arch}`
    )
  const archs = execFileSync("lipo", ["-archs", nono]).toString().trim()
  if (archs !== "arm64")
    throw new Error(`The app is arm64, but its nono is ${archs}`)
  if (!existsSync(join(dirname(nono), "LICENSE")))
    throw new Error("nono's licence must ship with it (Apache-2.0)")
  execFileSync(nono, ["--version"], { stdio: "inherit" })
}
