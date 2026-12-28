---
status: accepted
date: 2026-12-27
---

# The Browser's pages are Desktop's, and the Agent acts on them through the Host

driver's Browser showed a page beside a chat, and its Agent could open and
read it. We want the Agent to use the page too: click, type and navigate.
driver asked the window showing the chat, so it failed when nobody was
looking at that chat. A Session here runs with no window on it.

## Decisions

- **The Browser is an Extension** (`extensions/browser`), on by default. Its
  Web Part draws the toolbar and says where the page goes. Its Host Part has
  four Agent Tools: `browser_navigate`, `browser_read`, `browser_act` and
  `browser_wait`.
- **The page is a `WebContentsView` in Desktop's main process**, one per
  Session, made when first needed. It is destroyed when its Session is
  archived or deleted, or Desktop quits.
- **The Host asks Desktop, not a window.** Desktop is already a Client of
  its Host. It says that it lends a browser, and the Host API gains a
  request the Host sends it and a reply. These are never Events in the
  Event Log. An Extension reaches it through the Extension API as
  `browser`, in the workbench's words, never as raw DevTools commands. With
  no Desktop, a tool fails at once and says so.
- **The Agent acts on numbered controls.** `browser_read` lists the page's
  controls from its accessibility tree, each with a number good for that
  reading of the page. An action finds the same element, scrolls to it,
  checks nothing covers it, and sends real input. If it has gone, is
  covered, or the page has navigated, the action fails; it never falls back
  to a position or a similar control. There is no tool that runs script.
- **A hidden page is kept awake while a tool call needs it**, by focus
  emulation and a small screencast (`spikes/browser/FINDINGS.md`).
- **Acting on a site needs the person's yes**, once per site per Session.
  A site is an origin. Loopback addresses don't ask. It is checked when the
  action is sent, so a redirect asks again. Opening and reading don't ask.
  The Extension API gains `ask`, which asks a Question in the Session.
- **Pages are untrusted.** They get no preload, no Node, the sandbox and a
  persistent partition of their own, shared by all Sessions, so a sign-in
  is made once. They load only `http(s)`, never the Host's own origin.
  Permission requests and downloads are refused, and a popup opens in the
  same page. `lockdown.ts` holds the Workbench's windows as now, and leaves
  these pages to their own rules.
- **Agent Tools gain three things**: images in a result, a time limit each
  declares (15 seconds unless it says), which stops counting while a
  Question waits, and a signal when the Run is stopped.

## Consequences

- What the Agent reads on a page is untrusted text. Asking limits what it
  can do on a signed-in site, not what it can read there, or send
  elsewhere by opening an address.
- It is not a sandbox: the Agent still has a shell (adr/0008).
- Sign-ins that need a popup window may not work.
- A dialog the Agent sets off (`confirm()`) is answered through an Electron
  event that isn't public: DevTools can answer one, but the native box
  still opens in front of the person. A `@desktop` Scenario fails if an
  Electron upgrade changes it.
- The Host API, Extension API, Agent Runtime port and its Contract Suite,
  `adapters/pi`, and Desktop change together.
- A remote Host's Agent uses the browser of the Desktop connected to it, so
  "localhost" there is the person's machine, not the Host's. Phase 4 has to
  settle that.

## Considered

- **An `<iframe>`.** Most sites refuse it, and it can't be acted on.
- **Playwright with its own Chromium.** It runs without Desktop, but ships
  another browser, and the person can't share the page.
- **An extension for the person's own Chrome.** It has their sign-ins, and
  so everything they are signed in to. It could be a second way in later.
- **Clicking at coordinates in a screenshot.** It needs a Model that sees
  images, and misses when the page moves.
