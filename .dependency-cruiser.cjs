// The process, runtime and cycle rules (docs/architecture.md, adr/0005,
// adr/0008). ESLint's boundaries hold the edges between kinds of package;
// this holds what lint can't see whole: cycles, Node built-ins, and which
// package may touch processes, Electron and pi. Every `comment` says what to
// do instead. scripts/checks.test.ts proves each rule against fixtures.

/** @type {import("dependency-cruiser").IForbiddenRuleType[]} */
const forbidden = [
  {
    name: "no-cycles",
    severity: "error",
    comment:
      "A cycle (rule 8). Break it where the dependency points the wrong way: move the shared piece down a layer, or invert the edge with a port.",
    from: {},
    to: { circular: true },
  },
  {
    name: "processes-start-in-one-place",
    severity: "error",
    comment:
      "Only adapters/processes-* start a process (rule 2, adr/0008). Ask the Process Runner port from contexts/sandbox to start it, naming its Project and Purpose.",
    // The workbench's code; the repo's own tooling (scripts/) may spawn.
    from: {
      path: "^(apps|contexts|packages|adapters|extensions)/",
      pathNot: ["^adapters/processes-[^/]+/", "^apps/desktop/"],
    },
    to: { path: ["^(node:)?child_process$", "(^|/)node-pty($|/)"] },
  },
  {
    name: "electron-is-in-one-app",
    severity: "error",
    comment:
      "Only apps/desktop imports electron (rule 3): the Host runs on plain Node. Put what Desktop lends the Workbench in @workbench/desktop-bridge's surface, and implement it in apps/desktop.",
    from: { pathNot: "^apps/desktop/" },
    to: { path: ["^electron$", "(^|/)node_modules/electron/"] },
  },
  {
    name: "pi-is-in-one-package",
    severity: "error",
    comment:
      "Only adapters/pi knows pi (rule 1, adr/0003, adr/0004). Say it in the workbench's words through the Agent Runtime port (@workbench/agent-runtime), and translate in adapters/pi.",
    from: { pathNot: "^adapters/pi/" },
    to: { path: "(^|/)@earendil-works/" },
  },
  {
    name: "only-the-host-composes-pi",
    severity: "error",
    comment:
      "Only apps/host's composition root imports adapters/pi (rule 1). Everything else asks for an Agent Runtime and gets the one apps/host chose.",
    from: { pathNot: "^(apps/host|adapters/pi)/" },
    to: { path: "^adapters/pi/" },
  },
  {
    name: "workbench-has-no-node",
    severity: "error",
    comment:
      "The Workbench runs in a browser and is only a Client (rule 4): no Node built-ins. Ask the Host through @workbench/host-client, or Desktop through @workbench/desktop-bridge.",
    from: { path: "^apps/web/src/" },
    to: { dependencyTypes: ["core"] },
  },
  {
    name: "workbench-is-only-a-client",
    severity: "error",
    comment:
      "The Workbench never imports a context or an adapter (rule 4). Reach the Host through @workbench/host-client and the types in @workbench/host-api.",
    from: { path: "^apps/web/src/" },
    to: { path: "^(contexts|adapters)/" },
  },
  {
    name: "contexts-never-import-each-other",
    severity: "error",
    comment:
      "Contexts never import each other (rule 6). Declare a port in this context, named for what it needs, and let apps/host wire it to the other context.",
    from: { path: "^contexts/([^/]+)/" },
    to: { path: "^contexts/", pathNot: "^contexts/$1/" },
  },
  {
    name: "contexts-never-import-adapters",
    severity: "error",
    comment:
      "A context declares a port and never imports an adapter. Take the port as an argument of the use case; apps/host passes the adapter.",
    from: { path: "^contexts/" },
    to: { path: "^adapters/" },
  },
  {
    name: "contexts-do-no-io",
    severity: "error",
    comment:
      "A context does no I/O (docs/architecture.md, 'The four kinds of package'): no Node built-ins. Declare a port for what it needs, and implement it in an adapter.",
    from: { path: "^contexts/" },
    to: { dependencyTypes: ["core"] },
  },
  {
    name: "packages-through-their-exports",
    severity: "error",
    comment:
      "Import another package by its name (@workbench/<folder>), never by a relative path: its package.json exports are its boundary (adr/0005). If what you need isn't exported, it isn't public yet.",
    from: { path: "^(apps|contexts|packages|adapters|extensions)/([^/]+)/" },
    to: {
      path: "^(apps|contexts|packages|adapters|extensions)/",
      pathNot: "^$1/$2/",
      dependencyTypes: ["local"],
    },
  },
]

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden,
  options: {
    doNotFollow: { path: "(^|/)node_modules/" },
    exclude: {
      path: [
        "(^|/)node_modules/",
        "(^|/)dist/",
        "(^|/)release/",
        "\\.gen\\.ts$",
        "^spikes/",
        "^scripts/checks/fixtures/",
      ],
    },
    tsPreCompilationDeps: true,
    // For apps/web's "@/" paths; no other package has any.
    tsConfig: { fileName: "apps/web/tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"],
    },
  },
}
