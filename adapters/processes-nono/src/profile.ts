// A start's nono profile, rendered from its Sandbox Policy and the paths it
// needs to run (adr/0017). nono only expands a few variables in a profile,
// so every path is written out, real and absolute.
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs"
import { delimiter, isAbsolute, join, relative, sep } from "node:path"

/** What the Agent may touch, as paths: the Policy "Project", rendered. */
export type NonoPolicy = {
  /** Folders (or files) it may read and change. */
  changes: readonly string[]
  /** Paths inside what it changes that it may only read. */
  readOnly: readonly string[]
  /** Folders or files it may only read. */
  reads: readonly string[]
  /**
   * Where it may connect: `hosts` through nono's proxy, and `ports` on
   * this machine. Nothing else, and no names looked up.
   */
  network: { hosts: readonly string[]; ports: readonly number[] }
  /** What it adds to the child's environment. */
  env?: Readonly<Record<string, string>>
}

/** What a start needs to run at all, whatever its Policy (ProcessStart). */
export type Needs = { read: readonly string[]; write: readonly string[] }

/**
 * nono's `default` groups the profile leaves out: those that read the
 * person's home, write the system's temp folders, or read all of `/var`
 * and `/private` (where every program's temp files are). The commands
 * groups only stop nono starting `rm` and the like, not the Agent's
 * commands, and would stop a person's own `rm` wrapper.
 */
const EXCLUDED_GROUPS = [
  "user_tools",
  "system_read_macos",
  "system_write_macos",
  "system_write_linux",
  "dangerous_commands",
  "dangerous_commands_macos",
  "dangerous_commands_linux",
]

/** What a program on macOS needs to read: system_read_macos, less /var, /private, /tmp and /Applications. */
const MACOS_READS = [
  "/dev",
  "/bin",
  "/sbin",
  "/usr/bin",
  "/usr/sbin",
  "/usr/libexec",
  "/usr/local/bin",
  "/usr/lib",
  "/usr/local/lib",
  "/usr/share",
  "/System/Library",
  "/System/Volumes",
  "/System/Cryptexes",
  "/Library",
  "/etc",
  "/private/etc",
  "/var/db",
  "/private/var/db",
]

/**
 * What a program on Linux needs to read beyond nono's `system_read_linux`,
 * which grants only some of `/etc`: git reads `/etc/gitconfig`, and fails
 * if it is there and can't be read. Its secrets (`shadow`) are still kept
 * from the person, and so from the Agent, by their own permissions.
 */
const LINUX_READS = ["/etc"]

/** Devices a program writes: /dev/null, its tty, its fds. */
const DEVICE_WRITES: Record<string, readonly string[]> = {
  darwin: ["/dev"],
  linux: [
    "/dev/null",
    "/dev/zero",
    "/dev/full",
    "/dev/tty",
    "/dev/stdout",
    "/dev/stderr",
    "/dev/fd",
    "/dev/pts",
    "/proc/self/fd",
  ],
}

export type Rendering = {
  policy: NonoPolicy
  needs: Needs
  /** The start's own temp folder, its TMPDIR. */
  tmp: string
  /** The child's environment: its starter's, which nono passes on. */
  env: Readonly<Record<string, string>>
  /** Folders nono must not be granted: its own state, the State Dir. */
  guarded: readonly string[]
  /** The person's home: never granted whole, from PATH or anywhere. */
  home?: string
  platform?: NodeJS.Platform
}

/**
 * What keeps a macOS child from looking names up: nono leaves
 * mDNSResponder's socket open, which would let it resolve, and so leak,
 * any name. Linux's seccomp already refuses lookups.
 */
const MACOS_NO_LOOKUPS = [
  '(deny network-outbound (path "/private/var/run/mDNSResponder"))',
  '(deny network-outbound (path "/var/run/mDNSResponder"))',
]

/**
 * macOS's top-level links to `/private`, which a program follows: grants
 * name their real paths, so without these it can't read `/etc/hosts`, and
 * `localhost` doesn't resolve.
 */
const MACOS_SYMLINKS = ["/etc", "/tmp", "/var"].map(
  (link) => `(allow file-read-metadata (literal ${JSON.stringify(link)}))`
)

/** The profile for one start, as nono's JSON. */
export function renderProfile(rendering: Rendering) {
  const { filesystem, rules } = grantsFor(rendering)
  const { hosts, ports } = rendering.policy.network
  // nono runs no proxy without a host, and leaves the network open.
  if (hosts.length === 0) throw new Error("A Policy reaches at least one host")
  return {
    meta: { name: "workbench-project" },
    extends: "default",
    groups: { exclude: EXCLUDED_GROUPS },
    workdir: { access: "readwrite" },
    filesystem,
    network: { allow_domain: [...hosts], open_port: [...ports] },
    environment: environmentFor(rendering.env),
    ...(rules.length > 0 && { unsafe_macos_seatbelt_rules: rules }),
  }
}

/** What the start may read and write, and the Seatbelt rules that keep its read-only paths so. */
function grantsFor({
  policy,
  needs,
  tmp,
  env,
  guarded,
  home,
  platform = process.platform,
}: Rendering) {
  const grants = new Grants(guarded, home)
  const darwin = platform === "darwin"
  for (const path of [...policy.reads, ...needs.read, ...pathFolders(env.PATH)])
    grants.add("read", path)
  for (const path of darwin ? MACOS_READS : LINUX_READS)
    grants.add("read", path)
  for (const path of DEVICE_WRITES[platform] ?? []) grants.add("write", path)
  for (const path of [...needs.write, tmp]) grants.add("allow", path)

  const readOnly = policy.readOnly.map(real)
  for (const path of policy.changes.map(real)) {
    // Landlock can't deny inside a folder it allows: grant what is beside
    // each read-only path, and read it.
    if (!darwin && readOnly.some((p) => within(p, path)))
      grants.around(path, readOnly)
    else grants.add("allow", path)
  }
  for (const path of readOnly) grants.add("read", path)
  const rules = darwin
    ? [
        ...readOnly.map(
          (path) =>
            `(deny file-write* (${isFolder(path) ? "subpath" : "literal"} ${JSON.stringify(path)}))`
        ),
        ...MACOS_NO_LOOKUPS,
        ...MACOS_SYMLINKS,
      ]
    : []
  return { filesystem: grants.toJSON(), rules }
}

/**
 * The child's environment, as nono passes it on: every key its starter
 * gave it. XDG_* are nono's own, pointing it at the State Dir, so a child
 * that had them gets its starter's back.
 */
function environmentFor(env: Readonly<Record<string, string>>) {
  const xdg = Object.fromEntries(
    Object.entries(env).filter(([key]) => key.startsWith("XDG_"))
  )
  return {
    allow_vars: Object.keys(env).filter(
      (key) => !key.startsWith("NONO_") && !(key in xdg)
    ),
    ...(Object.keys(xdg).length > 0 && { set_vars: xdg }),
  }
}

/** Each folder on `PATH` that is there, absolute. */
function pathFolders(path: string | undefined) {
  return (path ?? "")
    .split(delimiter)
    .filter((p) => isAbsolute(p) && existsSync(p))
}

type Access = "read" | "write" | "allow"

/** The profile's filesystem grants, each path real and once. */
class Grants {
  private readonly folders = {
    read: new Set<string>(),
    write: new Set<string>(),
    allow: new Set<string>(),
  }
  private readonly files = {
    read: new Set<string>(),
    write: new Set<string>(),
    allow: new Set<string>(),
  }
  private readonly guarded: readonly string[]
  private readonly home: string | undefined
  constructor(guarded: readonly string[], home: string | undefined) {
    this.guarded = guarded
    this.home = home
  }

  add(access: Access, path: string) {
    if (!existsSync(path)) return
    const at = real(path)
    // nono refuses a grant holding its own state; the home whole is never
    // granted, even when it is on PATH.
    if (this.guarded.some((g) => within(real(g), at))) return
    if (this.home && within(real(this.home), at)) return
    ;(isFolder(at) ? this.folders : this.files)[access].add(at)
  }

  /** Allow everything in `folder` but `readOnly`, entry by entry. */
  around(folder: string, readOnly: readonly string[]) {
    for (const entry of readdirSync(folder)) {
      const path = join(folder, entry)
      if (readOnly.includes(path)) continue
      if (readOnly.some((p) => within(p, path) && p !== path))
        this.around(path, readOnly)
      else this.add("allow", path)
    }
  }

  toJSON() {
    const list = (set: Set<string>) => [...set].sort()
    return {
      read: list(this.folders.read),
      write: list(this.folders.write),
      allow: list(this.folders.allow),
      read_file: list(this.files.read),
      write_file: list(this.files.write),
      allow_file: list(this.files.allow),
    }
  }
}

const real = (path: string) => (existsSync(path) ? realpathSync(path) : path)
const isFolder = (path: string) =>
  existsSync(path) && statSync(path).isDirectory()
/** Whether `path` is `folder` or inside it. */
const within = (path: string, folder: string) => {
  const r = relative(folder, path)
  return r === "" || (!r.startsWith(`..${sep}`) && r !== ".." && !isAbsolute(r))
}
