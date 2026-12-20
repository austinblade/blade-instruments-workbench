---
status: accepted
date: 2026-12-19
---

# Blade Instruments UI is the design system

The Workbench installs Blade Instruments UI's theme, standards and
components from its shadcn registry (`../blade-instruments-ui`), and its
lint config enforces the standards. A generic component the Workbench needs
is added upstream, with its docs page, and then installed. Installed
components in `src/components/ui/` are never edited to pass a check.

## Consequences

A missing component holds up the work that needs it until it lands
upstream.
