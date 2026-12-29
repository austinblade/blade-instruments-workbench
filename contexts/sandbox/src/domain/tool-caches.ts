/*
 * The caches the Agent's tools write outside its Project, which the
 * Policy "Project" lets it change (adr/0017): pnpm's store and cache,
 * npm's cache, and corepack's. Named one by one, never a whole cache
 * folder: `~/.cache` and `~/Library/Caches` hold other programs' too.
 */

/** The Host's platform, as Node names it. */
export type Platform = "darwin" | "linux" | (string & {})

export type ToolCachesOf = {
  home: string
  platform: Platform
  /** The Host's environment, for where XDG moves them on Linux. */
  env: Readonly<Record<string, string | undefined>>
}

/** `parts` as one absolute path: the first is absolute already. */
const join = (...parts: string[]) => parts.join("/").replace(/\/{2,}/g, "/")

/** Where pnpm, npm and corepack keep their caches, by default. */
export function toolCaches({ home, platform, env }: ToolCachesOf) {
  const cache = env.XDG_CACHE_HOME ?? join(home, ".cache")
  const data = env.XDG_DATA_HOME ?? join(home, ".local", "share")
  const pnpm =
    platform === "darwin"
      ? [
          join(home, "Library", "pnpm", "store"),
          join(home, "Library", "Caches", "pnpm"),
        ]
      : [join(data, "pnpm", "store"), join(cache, "pnpm")]
  return [
    ...pnpm,
    join(home, ".npm"),
    env.COREPACK_HOME ?? join(home, ".cache", "node", "corepack"),
  ]
}

/**
 * What the Agent's environment adds so its caches stay apart from its
 * Project. On Linux pnpm hard-links its store into `node_modules`, so
 * changing one would change the store, and every Project linked to it:
 * there it copies instead. On macOS it clones, which shares nothing.
 */
export function toolCacheEnv(platform: Platform): Record<string, string> {
  return platform === "darwin"
    ? {}
    : { npm_config_package_import_method: "copy" }
}
