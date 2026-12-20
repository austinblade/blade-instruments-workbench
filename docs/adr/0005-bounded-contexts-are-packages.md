---
status: accepted
date: 2026-12-19
---

# Bounded contexts are packages in one monorepo, and their boundaries are checked

driver grew to tens of thousands of lines held together by convention. 34
of its files reached into a sibling package by deep relative paths. An
agent follows a written rule unevenly, but it fixes a failing check
reliably.

## Decisions

- **One pnpm monorepo**, with four kinds of package: `contexts/`,
  `packages/`, `adapters/` and `apps/`, plus `extensions/`
  (`docs/architecture.md`).
- **The hard boundary is `exports`.** Each package exposes only its public
  entry points, so a deep import fails to resolve.
- **Ports and adapters.** Contexts own their ports and import no I/O.
  Adapters implement one port each. Only `apps/*` compose them.
- **Contexts never import each other.** `apps/host` wires them through
  ports.
- **The rules are checked:**
  - `eslint-plugin-boundaries` enforces the layers inside a package and the
    edges between kinds, in the editor;
  - dependency-cruiser in `pnpm checks` catches cycles and enforces the
    pi, process, Electron and Node-built-in rules;
  - `max-lines` 400 and `complexity` 15, with no inline disables.
- **Every rule's message says what to do instead**, the way pi-crust's
  lint does.

## Considered

- **Folders in one app, checked by lint alone.** Cheaper, but a lint rule
  can be disabled, and resolution can't.
- **Nx.** Its boundary rule is good, but it brings a task runner we don't
  need.

## Consequences

More packages and more `package.json` files. Adding an edge between
packages is a deliberate edit, on purpose.
