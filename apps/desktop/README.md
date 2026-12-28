# Desktop

The Electron app around the Workbench (adr/0002). Its words are in
`CONTEXT.md`.

- `pnpm desktop` runs it from source: `electron .` on `src/main.ts`, with
  the Host from `apps/host/src/main.ts` and the Workbench from
  `apps/web/dist/client`. It runs beside the installed app, on its own
  State Dir (`Workbench Dev`), Host and sign-in.
- `pnpm --filter @workbench/desktop package` builds it as an app for
  Apple Silicon (adr/0011), with `scripts/package.ts`:
  `release/mac-arm64/Workbench.app`, `release/Workbench-<version>-arm64.dmg`
  to install from, and `release/Workbench-<version>-arm64-mac.zip` with
  `release/latest-mac.yml` for electron-updater to update from. It never
  publishes. `--version x.y.z` builds as that version (run it as
  `node scripts/package.ts --version …`: pnpm takes `--version` for its
  own). The app's icon is `build/icon.png`, drawn from `build/icon.svg`.
  - The app runs nothing from the checkout. `src/main.ts` is bundled into
    the app; the Host is bundled into `Contents/Resources/host/`, beside
    the adapters' outside dependencies in its `node_modules`; the Workbench
    is `Contents/Resources/web/`. `src/paths.ts` says which is used.
  - It signs with a Developer ID Application identity from the keychain if
    there is one; `CSC_IDENTITY_AUTO_DISCOVERY=false` builds unsigned. It
    notarizes when Apple's credentials are in the environment:
    `APPLE_KEYCHAIN_PROFILE`, or `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`
    and `APPLE_TEAM_ID`. The hardened runtime's exceptions are in
    `build/entitlements.mac.plist`, each with its reason.
- CI releases it: each push to main that passes is signed and notarized
  by the `desktop` job in `.github/workflows/ci.yml` and published to
  GitHub Releases as `0.1.<run>` by its `publish` job (adr/0011). A job
  GitHub gives no Mac is re-run by `retry-runnerless.yml`. The secrets are
  `MAC_CERT_P12_BASE64` and `MAC_CERT_PASSWORD` (the Developer ID
  Application certificate and its key, exported as a .p12), and
  `APPLE_API_KEY_P8`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER` (an App
  Store Connect API key, for notarizing).
- `src/github-updates.ts` is where Desktop finds newer versions: GitHub
  Releases, behind the `UpdateSource` port in `src/update-source.ts`.
