// `pnpm --filter @workbench/desktop package`: Desktop as an installable
// macOS app for Apple Silicon (adr/0011): release/Workbench-<version>-arm64
// .dmg to install from and .zip to update from, beside the unpacked
// release/mac-arm64/Workbench.app. Nothing is published: CI's release job
// does that (.github/workflows/ci.yml).
//
// `--version <x.y.z>` builds as that version; package.json's by default. CI
// gives each release its own, so every one is newer than the last.
//
// It signs with a Developer ID Application identity from the keychain, if
// there is one (CSC_IDENTITY_AUTO_DISCOVERY=false builds unsigned), and
// notarizes only when Apple's credentials are in the environment:
// APPLE_KEYCHAIN_PROFILE (and APPLE_KEYCHAIN), or APPLE_ID with
// APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID, or APPLE_API_KEY with
// APPLE_API_KEY_ID and APPLE_API_ISSUER.
//
// The app runs from wherever it is installed, so nothing in it may be a
// path into this checkout (src/paths.ts):
//   app.asar          main.mjs (src/main.ts, bundled) and preload.cjs
//   Resources/host/   the Host (apps/host/src/main.ts) bundled as main.mjs,
//                     the files its code runs by path, and node_modules
//                     holding only the adapters' outside dependencies
//   Resources/web/    the built Workbench, which the Host serves
//   Resources/nono/   the pinned nono the Host runs Agents under, checksum-
//                     checked by `pnpm nono`, and its licence (adr/0016)
import { execFileSync } from "node:child_process"
import {
  chmodSync,
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { parseArgs } from "node:util"

import { build as bundle, type Plugin } from "esbuild"
import { Arch, build, Platform, type Configuration } from "electron-builder"

import { stageNono } from "./stage-nono.ts"

const DESKTOP = resolve(import.meta.dirname, "..")
const ROOT = resolve(DESKTOP, "../..")
const STAGE = join(DESKTOP, "dist")
const RELEASE = join(DESKTOP, "release")

type Manifest = {
  name: string
  version: string
  description?: string
  license?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}
const manifest = (dir: string) =>
  JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest

const desktop = manifest(DESKTOP)
const { values: args } = parseArgs({ options: { version: { type: "string" } } })
const VERSION = args.version ?? desktop.version
if (!/^\d+\.\d+\.\d+$/.test(VERSION))
  throw new Error(`--version wants x.y.z, not ${VERSION}`)
const ELECTRON = packageDir("electron", DESKTOP)!
// What isn't the workspace's in each adapter, by the adapter needing it.
const OUTSIDE = adaptersDependencies()

/** Each node_modules shipped: the packages in it, by their source. */
const PLACED = new Map<string, Map<string, string>>()

// The bundles are ES modules whose dependencies may be CommonJS, which
// reach for `require` and `__dirname`; these give them Node's own.
const BANNER = [
  `import { createRequire as __wbRequire } from "node:module";`,
  `import { fileURLToPath as __wbPath } from "node:url";`,
  `import { dirname as __wbDirname } from "node:path";`,
  `const require = __wbRequire(import.meta.url);`,
  `const __filename = __wbPath(import.meta.url);`,
  `const __dirname = __wbDirname(__filename);`,
].join("\n")

rmSync(STAGE, { recursive: true, force: true })
rmSync(RELEASE, { recursive: true, force: true })

step("Building the Workbench")
execFileSync("pnpm", ["--filter", "@workbench/web", "build"], {
  cwd: ROOT,
  stdio: "inherit",
})
cpSync(join(ROOT, "apps/web/dist/client"), join(STAGE, "web"), {
  recursive: true,
})

step("Bundling Desktop's main process")
await bundle({
  ...common(),
  entryPoints: [join(DESKTOP, "src/main.ts")],
  outfile: join(STAGE, "app/main.mjs"),
  external: ["electron"],
})
cpSync(join(DESKTOP, "src/preload.cjs"), join(STAGE, "app/preload.cjs"))
writeFileSync(
  join(STAGE, "app/package.json"),
  JSON.stringify(
    {
      name: "workbench",
      productName: "Workbench",
      version: VERSION,
      description: "A workbench for coding agents",
      author: "Austin Blade",
      license: manifest(ROOT).license,
      private: true,
      type: "module",
      main: "main.mjs",
    },
    null,
    2
  )
)

step("Bundling the Host")
const shipped = await bundleHost(join(STAGE, "host"))
for (const name of shipped)
  ship(name, packageDir(name, OUTSIDE.get(name)!)!, join(STAGE, "host"))
makeExecutablesExecutable(join(STAGE, "host/node_modules"))
assertShipped(join(STAGE, "host"))

step("Staging the pinned nono")
stageNono(ROOT, join(STAGE, "nono"))

step("Packaging Workbench.app")
await build({
  projectDir: DESKTOP,
  targets: Platform.MAC.createTarget(["dmg", "zip"], Arch.arm64),
  publish: "never",
  config: config(),
})
console.log(`\nDone: ${relative(process.cwd(), RELEASE)}/`)

function config(): Configuration {
  const entitlements = join(DESKTOP, "build/entitlements.mac.plist")
  return {
    appId: "com.bladeinstruments.workbench",
    productName: "Workbench",
    directories: { app: join(STAGE, "app"), output: RELEASE },
    electronVersion: manifest(ELECTRON).version,
    // main.mjs is bundled, so the app has no node_modules of its own: false
    // says they are handled here, and none are installed, rebuilt or copied.
    beforeBuild: async () => false,
    nodeGypRebuild: false,
    asar: true,
    extraResources: [
      { from: join(STAGE, "web"), to: "web" },
      { from: join(STAGE, "nono"), to: "nono" },
    ],
    // The Host's node_modules are its own, which extraResources won't copy.
    // Before signing, so what is in them is signed with the app.
    afterPack: async ({ appOutDir, packager }) => {
      const app = `${packager.appInfo.productFilename}.app`
      cpSync(
        join(STAGE, "host"),
        join(appOutDir, app, "Contents/Resources/host"),
        {
          recursive: true,
        }
      )
    },
    mac: {
      icon: join(DESKTOP, "build/icon.png"),
      category: "public.app-category.developer-tools",
      target: [
        { target: "dmg", arch: "arm64" },
        // electron-updater installs from the ZIP on macOS.
        { target: "zip", arch: "arm64" },
      ],
      // A Developer ID Application identity, for outside the App Store.
      type: "distribution",
      hardenedRuntime: true,
      gatekeeperAssess: false,
      entitlements,
      entitlementsInherit: entitlements,
      notarize: notarizing(process.env),
    },
    publish: [
      {
        provider: "github",
        owner: "austinblade",
        repo: "blade-instruments-workbench",
        releaseType: "release",
      },
    ],
  }
}

/** Whether Apple's credentials for notarizing are in `env`. */
function notarizing(env: Record<string, string | undefined>) {
  return Boolean(
    env.APPLE_KEYCHAIN_PROFILE ||
    (env.APPLE_ID && env.APPLE_APP_SPECIFIC_PASSWORD && env.APPLE_TEAM_ID) ||
    (env.APPLE_API_KEY && env.APPLE_API_KEY_ID && env.APPLE_API_ISSUER)
  )
}

function common() {
  return {
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    banner: { js: BANNER },
    logLevel: "warning",
    legalComments: "none",
  } as const
}

/**
 * Bundle the Host into `outdir`, with every workspace package and every
 * third-party one inside it, except an adapter's outside dependency: that
 * is the outside world itself (a native module, an Agent Runtime started
 * by path), so it ships as its own package, whether imported or only
 * found with `import.meta.resolve("<package>/...")`, which esbuild leaves
 * alone and so never sees. A file the code runs by path,
 * `new URL("./<file>.ts", import.meta.url)`, is bundled beside it as
 * `<file>.mjs`. Returns the packages left outside.
 */
async function bundleHost(outdir: string) {
  const kept = new Set<string>()
  const entries = new Set([join(ROOT, "apps/host/src/main.ts")])
  const plugin: Plugin = {
    name: "workbench-host",
    setup(on) {
      on.onResolve({ filter: /^[^./]/ }, ({ path }) => {
        const name = packageName(path)
        if (!OUTSIDE.has(name)) return undefined
        kept.add(name)
        return { path, external: true }
      })
      on.onLoad({ filter: /\.ts$/ }, ({ path }) => {
        if (path.includes("/node_modules/")) return undefined
        const code = readFileSync(path, "utf8")
        for (const [, specifier] of code.matchAll(
          /import\.meta\.resolve\(\s*"([^".][^"]*)"/g
        )) {
          const name = packageName(specifier!)
          if (OUTSIDE.has(name)) kept.add(name)
        }
        const source = code.replace(
          /new URL\(\s*"\.\/([\w.-]+)\.ts"\s*,\s*import\.meta\.url\s*\)/g,
          (_, file: string) => {
            entries.add(join(dirname(path), `${file}.ts`))
            return `new URL("./${file}.mjs", import.meta.url)`
          }
        )
        return { contents: source, loader: "ts" }
      })
    },
  }
  // Each entry may name more files it runs: bundle until none are new.
  for (let built = 0; built < entries.size;) {
    built = entries.size
    const names = [...entries].map((entry) => basename(entry, ".ts"))
    if (new Set(names).size !== names.length)
      throw new Error(`Two files the Host runs share a name: ${names}`)
    await bundle({
      ...common(),
      entryPoints: [...entries],
      outdir,
      outExtension: { ".js": ".mjs" },
      entryNames: "[name]",
      plugins: [plugin],
    })
  }
  return kept
}

/**
 * Every adapter's outside dependency is in the Host's node_modules. One
 * the bundle didn't keep is one the Host reaches some way esbuild can't
 * see, and the installed app fails without it; CI packages each pull
 * request, so this fails there first.
 */
function assertShipped(host: string) {
  const missing = [...OUTSIDE].filter(
    ([name]) => !existsSync(join(host, "node_modules", name, "package.json"))
  )
  if (missing.length === 0) return
  const list = missing
    .map(([name, dir]) => `${name} (${relative(ROOT, dir)})`)
    .join(", ")
  throw new Error(
    `The Host would ship without ${list}. The bundle never saw it used: ` +
      `teach bundleHost how the Host reaches it, or drop the dependency.`
  )
}

/** Every adapter's outside dependencies: what isn't the workspace's. */
function adaptersDependencies() {
  const names = new Map<string, string>()
  for (const adapter of readdirSync(join(ROOT, "adapters"))) {
    const dir = join(ROOT, "adapters", adapter)
    if (!existsSync(join(dir, "package.json"))) continue
    for (const name of Object.keys(manifest(dir).dependencies ?? {}))
      if (!name.startsWith("@workbench/")) names.set(name, dir)
  }
  return names
}

/**
 * Copy package `name` (found at `real`) and its dependencies into
 * `root`/node_modules as npm would lay them out: each at the top, unless
 * another version holds that place, then beneath what needs it.
 */
function ship(name: string, real: string, root: string) {
  const place = (name: string, real: string, scopes: string[]) => {
    // The nearest node_modules holding `name` is what Node would load.
    const nearest = scopes.findIndex((scope) => PLACED.get(scope)?.has(name))
    if (nearest >= 0 && PLACED.get(scopes[nearest]!)?.get(name) === real) return
    // Else the outermost one nearer than that, so others may share it.
    const scope = scopes[(nearest < 0 ? scopes.length : nearest) - 1]!
    const target = join(scope, name)
    if (!PLACED.has(scope)) PLACED.set(scope, new Map())
    PLACED.get(scope)!.set(name, real)
    cpSync(real, target, {
      recursive: true,
      dereference: true,
      // Prebuilt binaries for other machines than the one packaged for.
      filter: (path) => !/\/prebuilds\/(?!darwin-arm64(\/|$))[^/]+/.test(path),
    })
    const pkg = manifest(real)
    const wanted = {
      ...pkg.peerDependencies,
      ...pkg.optionalDependencies,
      ...pkg.dependencies,
    }
    for (const dep of Object.keys(wanted)) {
      const found = packageDir(dep, real)
      // An optional or peer dependency that isn't installed stays absent.
      if (found) place(dep, found, [join(target, "node_modules"), ...scopes])
    }
  }
  place(name, real, [join(root, "node_modules")])
}

/** Where `name` resolves from `from`, by Node's node_modules lookup. */
function packageDir(name: string, from: string): string | undefined {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name)
    if (existsSync(join(candidate, "package.json")))
      return realpathSync(candidate)
    if (dirname(dir) === dir) return undefined
  }
}

function packageName(specifier: string) {
  const parts = specifier.split("/")
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!
}

/**
 * pnpm can unpack a prebuilt executable (node-pty's spawn-helper) without
 * its execute bit, and an installed app can't fix that at run time: give
 * every Mach-O executable that isn't a library its bit back.
 */
function makeExecutablesExecutable(dir: string) {
  for (const entry of readdirSync(dir, { recursive: true })) {
    const file = join(dir, `${entry}`)
    if (/\.(node|dylib|so)$/.test(file) || !statSync(file).isFile()) continue
    if (isMachO(file)) chmodSync(file, statSync(file).mode | 0o111)
  }
}

function isMachO(file: string) {
  const head = Buffer.alloc(4)
  const fd = openSync(file, "r")
  try {
    if (readSync(fd, head, 0, 4, 0) < 4) return false
  } finally {
    closeSync(fd)
  }
  const magic = head.readUInt32BE(0)
  // 64-bit and 32-bit, either byte order, and universal (fat) binaries.
  return [0xfeedfacf, 0xcffaedfe, 0xfeedface, 0xcefaedfe, 0xcafebabe].includes(
    magic
  )
}

function step(what: string) {
  console.log(`\n▸ ${what}`)
  mkdirSync(STAGE, { recursive: true })
}
