# Catalogue

How the workbench says what it can do, and proves it (adr/0006).

## Language

**Capability**:
Something a person can do with the workbench, in the workbench's words.
Each Capability has one Feature.
_Avoid_: feature (loosely), story

**Feature**:
A Gherkin file, `features/<area>/<verb-phrase>.feature`, that catalogues
one Capability: who wants it and why, and its Rules.
_Avoid_: spec, test file

**Rule**:
A sentence that is true of the workbench, with one to three Scenarios as
its examples. The Rule is the requirement.
_Avoid_: acceptance criterion

**Seam**:
Where a Scenario is proven, named by its one tag: `@host`, `@web` or
`@desktop`. `@desktop` is for what Desktop does with Hosts and windows:
real Electron over a real Host, as its own process, on the Fake Runtime.
_Avoid_: layer, level, e2e

**Pending**:
A Scenario agreed but not built, tagged `@pending` with its `@issue-<n>`.
_Avoid_: skipped, todo, wip
