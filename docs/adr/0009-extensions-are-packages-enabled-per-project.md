---
status: proposed
date: 2026-12-19
---

# Extensions are packages, enabled per Project, behind a message-only API

What the workbench shows beside a conversation differs by project. That
covers the canvas, whiteboard, design board, files, previews, terminal,
browser and walkthroughs. driver compiled every gui into the app through a
291-line contribution contract that re-exported the app's furniture, and
toggling one needed a reload.

## Decisions

- **An Extension is a package**, `extensions/<id>/`. It has a manifest, and
  any of the following:
  - **Views**, in its web part;
  - **Agent Tools**, declared as data;
  - a **host part** that acts on its tools' calls and keeps its documents.
- **It sees only `packages/extension-api`.** Everything that crosses that
  API is serialisable data: a tool call in, an event out, a request from its
  Views to its host part. So its host part can later move to a worker or a
  sandboxed process without a rewrite.
- **The core is not an Extension.** Sessions, the conversation, the Rail,
  source control and settings are always there.
- **Each Project's settings say which Extensions are on.** A Session gets
  the tools of the Extensions enabled when it opens. A change applies to
  Sessions opened after it, and the Workbench says so.
- **Built-in Extensions are compiled in now**, through one registry per
  app. Nothing may assume an Extension is trusted compiled code.

## Not now

Extensions loaded from a Project's repo. They would need:

- Project trust;
- a host part out of process, under the Project's Sandbox Policy;
- isolated Views.
