// @ts-check
// The workbench's architecture as lint (docs/architecture.md, adr/0005):
// which kind of package may import which, the layers inside a context, and
// the size of a file. Every message says what to do instead, because an
// agent reads it at the moment it fails.
//
// `workbench(root)` is shared by the root config, apps/web's config (which
// adds Blade Instruments UI's standards) and scripts/checks.test.ts (which
// runs it over deliberately bad fixtures to prove each rule bites).

import js from "@eslint/js"
import boundaries from "eslint-plugin-boundaries"
import { builtinRules } from "eslint/use-at-your-own-risk"
import globals from "globals"
import tseslint from "typescript-eslint"

const CODE = ["**/*.{ts,tsx,js,mjs,cjs}"]
const SEE = "See docs/architecture.md, 'Dependency rules'."

// ---- What each file is ----------------------------------------------------

const ELEMENTS = [
  { type: "package", pattern: "packages/*", capture: ["name"] },
  // domain/, application/, testing/ inside a context's src/. Before
  // "context": the first descriptor that matches names the element.
  { type: "layer", pattern: "contexts/*/src/*", capture: ["context", "layer"] },
  { type: "context", pattern: "contexts/*", capture: ["context"] },
  { type: "adapter", pattern: "adapters/*", capture: ["name"] },
  { type: "app", pattern: "apps/*", capture: ["name"] },
  { type: "extension", pattern: "extensions/*", capture: ["name"] },
].map((element) => ({ ...element, partialMatch: false }))

const FILES = [
  // The one file in an app that may import Extensions (adr/0009).
  { pattern: "apps/*/src/registry.{ts,tsx}", category: "registry" },
  // The `@host` Seam, which meets the Host as its Clients do (adr/0006).
  { pattern: "apps/host/test/**", category: "seam" },
  // The dev server's config, which runs in Node beside the Workbench.
  { pattern: "apps/web/vite.config.ts", category: "dev-server" },
]

// ---- Selectors ------------------------------------------------------------

/** @param {...string} names */
const pkg = (...names) =>
  names.map((name) => ({ element: { type: "package", captured: { name } } }))
/** @param {string} name */
const app = (name) => ({ element: { type: "app", captured: { name } } })
/**
 * A layer of a context: the importing file's own, unless `context` says.
 * @param {string} name
 */
const layer = (name, context = "{{ from.element.captured.context }}") => ({
  element: { type: "layer", captured: { context, layer: name } },
})
/** A context through its exports: "." and "./testing". */
const anyContext = [
  { element: { type: "context" } },
  { element: { type: "layer", captured: { layer: "testing" } } },
]
const fromContext = [
  { element: { type: "context" } },
  { element: { type: "layer" } },
]
/** The entry of the importing file's own context. */
const sameContext = {
  element: {
    type: "context",
    captured: { context: "{{ from.element.captured.context }}" },
  },
}

// ---- Who may import whom: every edge not drawn is forbidden ----------------

/** @typedef {object | object[]} Selector */
/** @param {Selector} from @param {Selector} to */
const allow = (from, to) => ({ from, allow: { to } })
/** @param {Selector} from @param {Selector} to @param {string} message */
const disallow = (from, to, message) => ({ from, disallow: { to }, message })

const EDGES = [
  // packages/: contracts and the kernel.
  allow(pkg("host-api"), pkg("kernel")),
  allow(
    pkg("agent-runtime", "extension-api", "host-client"),
    pkg("kernel", "host-api")
  ),
  allow(pkg("desktop-bridge"), pkg("kernel")),

  // contexts/: the entry reaches its own layers; the layers point inward.
  allow({ element: { type: "context" } }, [
    layer("domain", "{{ from.element.captured.context }}"),
    layer("application", "{{ from.element.captured.context }}"),
  ]),
  allow(fromContext, pkg("kernel", "host-api")),
  allow(
    [
      { element: { type: "context" } },
      layer("application", "*"),
      layer("testing", "*"),
    ],
    pkg("agent-runtime", "extension-api")
  ),
  allow(layer("application", "*"), layer("domain")),
  allow(layer("testing", "*"), [
    layer("domain"),
    layer("application"),
    {
      element: {
        type: "context",
        captured: { context: "{{ from.element.captured.context }}" },
      },
    },
  ]),

  // adapters/: one port each.
  allow({ element: { type: "adapter" } }, [
    ...pkg("kernel", "agent-runtime"),
    ...anyContext,
  ]),

  // apps/: composition roots.
  allow(app("host"), [
    ...anyContext,
    { element: { type: "adapter" } },
    ...pkg("kernel", "host-api", "agent-runtime", "extension-api"),
  ]),
  // The `@host` Seam proves a Scenario about Clients through the real
  // client; the Host itself never is one.
  allow({ ...app("host"), file: { categories: "seam" } }, pkg("host-client")),
  allow(
    app("web"),
    pkg("kernel", "host-api", "host-client", "desktop-bridge", "extension-api")
  ),
  allow(
    app("desktop"),
    pkg("kernel", "host-client", "desktop-bridge", "local-host")
  ),
  // The local Host, as this machine finds it: the Host writes it, Desktop
  // and the dev server read it.
  allow(app("host"), pkg("local-host")),
  allow(
    { ...app("web"), file: { categories: "dev-server" } },
    pkg("local-host")
  ),

  // extensions/: one API.
  allow(
    { element: { type: "extension" } },
    pkg("kernel", "host-api", "extension-api")
  ),

  // The edges people reach for, refused with what to do instead. After the
  // allows, because the last policy that matches decides.
  disallow(
    layer("domain", "*"),
    [
      layer("application"),
      layer("testing"),
      sameContext,
      ...pkg("agent-runtime", "extension-api", "host-client", "desktop-bridge"),
    ],
    "Domain code is pure (rule 7): it imports only kernel, host-api and its own domain/. Move this into application/, or take what it needs as a parameter."
  ),
  disallow(
    layer("application", "*"),
    [layer("testing"), sameContext],
    "application/ imports domain/ and its ports, never the context's entry or its testing/. Dependencies point inward."
  ),
  disallow(
    fromContext,
    [
      {
        element: {
          type: "context",
          captured: { context: "!{{ from.element.captured.context }}" },
        },
      },
      {
        element: {
          type: "layer",
          captured: { context: "!{{ from.element.captured.context }}" },
        },
      },
    ],
    "Contexts never import each other (rule 6). Declare a port in this context, named for what it needs, and let apps/host wire it to the other context."
  ),
  disallow(
    fromContext,
    { element: { type: "adapter" } },
    "A context declares a port and never imports an adapter. Take the port as an argument of the use case; apps/host passes the adapter."
  ),
  disallow(
    { element: { type: "adapter" } },
    { element: { type: "adapter" } },
    "An adapter implements one port and never imports another adapter. If it needs another's work, depend on that port, and let apps/host compose them."
  ),
  disallow(
    { element: { type: "app" } },
    { element: { type: "app" } },
    "Apps never import each other. Move what they share into a package in packages/, or talk over the Host API."
  ),
  disallow(
    app("web"),
    [
      ...anyContext,
      { element: { type: "layer" } },
      { element: { type: "adapter" } },
    ],
    "The Workbench is only a Client (rule 4): it never imports a context or an adapter. Reach the Host through @workbench/host-client and the types in @workbench/host-api."
  ),
  disallow(
    { element: { type: "package" } },
    [
      ...anyContext,
      { element: { type: "layer" } },
      { element: { type: "adapter" } },
      { element: { type: "app" } },
    ],
    "packages/ hold contracts and the kernel: they never import a context, an adapter or an app. Move the type into the package, or the code out of it."
  ),
  disallow(
    [
      { element: { type: "app" } },
      ...fromContext,
      { element: { type: "adapter" } },
      { element: { type: "package" } },
    ],
    { element: { type: "extension" } },
    "Extensions are imported only by an app's registry, src/registry.ts (adr/0009). Add the Extension there; everything else reaches it through extension-api."
  ),
  // The one place an app may import an Extension.
  allow(
    [
      { ...app("host"), file: { categories: "registry" } },
      { ...app("web"), file: { categories: "registry" } },
    ],
    { element: { type: "extension" } }
  ),
]

const DEFAULT_MESSAGE =
  "No edge from {{ from.element.types.[0] }} {{ from.element.path }} to {{ to.element.types.[0] }} {{ to.element.path }}. " +
  `Every edge not drawn is forbidden. ${SEE} ` +
  "If the design needs this edge, draw it there first, then add it to eslint.workbench.js."

// ---- The config -----------------------------------------------------------

/**
 * @param {{ root: string }} options `root` is the repository (or a fixture
 *   laid out like it): element patterns are relative to it.
 * @returns {import("eslint").Linter.Config[]}
 */
export function workbench({ root }) {
  return [
    // No opting out in place: an eslint-disable comment is ignored, and
    // reported, which --max-warnings 0 turns into a failure. To change a
    // rule, change it here, where the change is reviewed.
    { linterOptions: { noInlineConfig: true } },
    { files: CODE, ...js.configs.recommended },
    ...tseslint.configs.recommended.map((config) => ({
      ...config,
      files: CODE,
    })),
    {
      files: CODE,
      languageOptions: {
        globals: { ...globals.node, ...globals.browser },
        parserOptions: { tsconfigRootDir: root },
      },
      plugins: {
        boundaries: /** @type {import("eslint").ESLint.Plugin} */ (boundaries),
        workbench: { rules: sizeRules },
      },
      settings: {
        "boundaries/root-path": root,
        "boundaries/elements": ELEMENTS,
        "boundaries/files": FILES,
        "boundaries/legacy-templates": false,
        "import/resolver": {
          typescript: {
            // The solution, which reaches every package's tsconfig.json
            // through its references (and so apps/web's "@/" paths).
            project: `${root}/tsconfig.json`,
          },
        },
      },
      rules: {
        "boundaries/dependencies": [
          "error",
          { default: "disallow", message: DEFAULT_MESSAGE, policies: EDGES },
        ],
        "workbench/max-lines": [
          "error",
          { max: 400, skipBlankLines: false, skipComments: false },
        ],
        "workbench/complexity": ["error", 15],
        "@typescript-eslint/no-unused-vars": [
          "error",
          { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
        ],
      },
    },
    {
      // CommonJS, where something requires it (Electron's sandboxed preload).
      files: ["**/*.cjs"],
      languageOptions: { sourceType: "commonjs" },
      rules: { "@typescript-eslint/no-require-imports": "off" },
    },
  ]
}

// ---- Size, with what to do instead -----------------------------------------

/**
 * ESLint's own rule, reporting its own message followed by `advice`. Core
 * rules' messages can't be configured, and a bare "too many lines" says
 * nothing about how to fix it.
 * @param {string} name
 * @param {string} advice
 * @returns {import("eslint").Rule.RuleModule}
 */
function withAdvice(name, advice) {
  const rule = /** @type {import("eslint").Rule.RuleModule} */ (
    builtinRules.get(name)
  )
  const messages = rule.meta?.messages ?? {}
  return {
    meta: { ...rule.meta, messages: undefined },
    create(context) {
      /** @param {any} descriptor */
      const report = (descriptor) => {
        const { messageId, data = {}, message: own, ...rest } = descriptor
        const text = String(own ?? messages[messageId] ?? "").replace(
          /\{\{\s*(\w+)\s*\}\}/g,
          (_, key) => String(data[key])
        )
        context.report({ ...rest, message: `${text} ${advice}` })
      }
      return rule.create(Object.create(context, { report: { value: report } }))
    },
  }
}

const sizeRules = {
  "max-lines": withAdvice(
    "max-lines",
    "A file over 400 lines has more than one reason to change: split it along a seam, never into a utils file."
  ),
  complexity: withAdvice(
    "complexity",
    "Split the function along its cases, or move a decision into a smaller named function."
  ),
}
