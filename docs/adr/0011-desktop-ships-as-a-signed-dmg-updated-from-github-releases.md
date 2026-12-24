---
status: accepted
date: 2026-12-23
---

# Desktop ships as a signed DMG, updated from GitHub Releases

Desktop runs from a checkout with `electron .`: its main process, its
Host and the Workbench are all read from the repository. To be installed
by someone who never clones it, Desktop has to be an app that runs from
wherever it is put, that macOS will open, and that can update itself.

## Decisions

- **Apple Silicon only, for now.** One target, `darwin-arm64`. An Intel or
  universal build, Windows and Linux wait until someone needs them.
- **Signed with a Developer ID, under the hardened runtime, and
  notarized.** That is what Gatekeeper opens without a warning outside the
  App Store. The hardened runtime is relaxed only where the runtime needs
  it (`apps/desktop/build/entitlements.mac.plist`): JIT and unsigned
  executable memory, for V8 in Electron and in the Host and Agents that
  run on its binary as Node (adr/0002). Library validation stays on,
  because every native module ships inside the app and is signed with it.
  The `RunAsNode` fuse stays on (adr/0002). Notarizing runs only when
  Apple's credentials are in the environment, so a local build needs none.
- **A DMG to install, a ZIP to update.** The DMG is what a person
  downloads; electron-updater on macOS installs from the ZIP. Both are
  attached to each release, with the feed file (`latest-mac.yml`) that
  names them.
- **GitHub Releases is the feed, and the repository is public.** An
  installed app reads a public repository's releases with no token; a
  private one would need a token inside every copy. Published releases
  only, never drafts or prereleases.
- **Every push to main that passes CI is a release.** CI's `desktop` job
  (`.github/workflows/ci.yml`) signs and notarizes it, and its `publish`
  job, once `verify` and `desktop` pass, uploads to a draft and
  publishes the draft once every file is on it, so no installed copy
  reads a feed naming a file not there yet. Its version is major.minor
  from Desktop's `package.json` and the run number as patch, always
  higher than the last. A push that changes only docs, specs, spikes or
  CI releases nothing, so installed copies aren't asked to restart for
  it. `package.ts` itself never publishes, and a local build needs no
  credentials.
- **electron-builder packages, electron-updater updates.** One project
  for both halves, so the feed the build writes is the one the updater
  reads (`app-update.yml` in the app).
- **The app is bundled, and runs nothing from the checkout.** Desktop's
  main process is one bundle in the app. The Host is its own bundle in
  the app's resources, beside the built Workbench it serves, and runs on
  Desktop's binary as today. Adapters' outside dependencies (the pinned
  pi, node-pty) ship as packages beside it, because each is started or
  loaded by path; everything else is inside a bundle.
- **Updates download in the background, and install only when the person
  chooses Restart to update.** Desktop never installs on quit and never
  restarts on its own. The Host it leaves running is of the old Version,
  so the new Desktop replaces it as it does any Host of another Version
  (adr/0001).

## Considered

- **Releasing by hand from a tag.** Rejected for now: one person ships,
  and main is kept releasable by CI, so a manual step only delays what
  has already passed. Raise the minor in `package.json` to mark a
  milestone.
- **An R2 bucket as the feed, as driver has.** Rejected: it would keep
  the repository private, but needs a bucket, a domain and keys, where a
  public repository's Releases need nothing.

- **Electron Forge.** Rejected: its macOS updates go through Electron's
  own Squirrel.Mac, which wants an update server or update.electronjs.org
  (public repositories only). electron-updater reads a static feed from
  GitHub Releases.
- **Shipping the TypeScript and running it with Node's type stripping.**
  Rejected: Node won't strip types under `node_modules`, which is where a
  packaged app's workspace packages would be.
