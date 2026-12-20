---
status: accepted
date: 2026-12-19
---

# Features are the capability catalogue, as in pi-crust

What the workbench can do is written in one readable place, and that place
can't lie, because it runs. This is pi-crust's practice, adopted as is.

## Decisions

- **One Feature per capability**, in
  `features/<area>/<verb-phrase>.feature`. A Feature opens with who wants
  the capability and why, and lists what isn't checked automatically.
- **Rules are sentences that are true of the workbench.** Each has one to
  three Scenarios as examples.
- **Every Scenario has exactly one Seam tag:**
  - `@host`: the composed Host over the fake runtime, with real files and
    real git;
  - `@web`: the real Workbench in Vitest browser mode over an in-memory
    Host;
  - `@desktop`: what Desktop does with Hosts and windows. Real Electron,
    driven by Playwright, over real Hosts run as their own processes on the
    Fake Runtime, in a temporary home, State Dir and Electron user data.
- **`@pending` marks a Scenario that is agreed but not built.** It carries
  exactly one `@issue-<n>`. Paired work leaves nothing pending.
- **`scripts/test.mjs` checks and counts.** It checks the catalogue's tags,
  runs every Seam, and fails on any expected Scenario that didn't run.
- **The Features are the documentation.** Nothing is generated from them,
  for now.
- **Steps say intent in the context's words.** Drivers do the mechanics.
  Elements are found by role, name or `data-` attribute.

## Not now

Rendering the catalogue as a page or a View.
