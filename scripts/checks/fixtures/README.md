# Fixtures for scripts/checks.test.ts

A tree laid out like the repository, holding one deliberately bad file per
rule, named for what it does wrong, beside good files that must pass. The
real `pnpm checks` never sees it: ESLint, dependency-cruiser, TypeScript
and Prettier all ignore this folder.
