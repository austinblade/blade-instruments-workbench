# Spike: act on and see a page nobody is looking at

Throwaway. It tests the risky part of adr/0015: an Agent reading, clicking,
typing on and taking a picture of an Electron `WebContentsView` that isn't
on screen, because its Session isn't.

macOS (Darwin 27.2), Electron 45.8.2. Run it with `pnpm install
--ignore-workspace && pnpm spike` (`ONLY=+both` for the chosen way only).
Its test page has a button, a field, a closed shadow root, a covered button,
a button below the fold and a frame from another site.

## What happens to a hidden page

| | Reads | Input | `capturePage` | CDP screenshot |
|---|---|---|---|---|
| On screen | yes | yes | yes | yes |
| Hidden, detached, window hidden or minimized | yes | **times out, or is lost** | fails | yes |
| + focus emulation | yes | yes, but up to 1s late | yes | timed out |
| + screencast | yes | times out, or is lost | fails | yes |
| **+ both** | yes | yes, under 25ms | yes | yes |

A hidden page stops drawing, and Chromium holds input for the next frame.
Some calls returned success although the page never got the click, so a call
that returns is not proof of a click. `backgroundThrottling: false` doesn't
help.

**Use both**: `Emulation.setFocusEmulationEnabled` and a 16px
`Page.startScreencast` with each frame acknowledged. Every action landed in
18 of 18 probes: view hidden, window hidden and window minimized. None took
the window's focus. The page then draws at full rate, so keep it awake only
while a tool call needs it.

## Also found

- CDP input is trusted (`event.isTrusted`), and reaches closed shadow roots
  and frames from another site (each is its own CDP session, by
  `Target.setAutoAttach`).
- The accessibility tree lists the controls, by role and name, in 2–5ms on
  this small page.
- A control removed since it was read fails with "Node is detached from
  document". `DOM.getNodeForLocation` tells when another element covers one.
- `confirm()` was answered over CDP and didn't freeze the page.

## Not tested

- Turning both off and on again on one page, or a page moving between shown
  and hidden during an action.
- Real, heavy sites, file choosers, downloads, and sign-ins that need a
  popup window.
- Linux and Windows.
