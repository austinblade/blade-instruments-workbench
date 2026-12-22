/*
 * Prepares an HTML document for a sandboxed iframe (`sandbox="allow-scripts"`):
 * strict Content-Security-Policy, Workbench theme CSS variables, and a small
 * postMessage listener so Light/Dark theme toggles update live.
 */

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "style-src 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "img-src data: blob:",
  "font-src data: https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
].join("; ")

export type FrameTheme = {
  readonly dark: boolean
  readonly vars: Readonly<Record<string, string>>
}

function cssVarsBlock(vars: Readonly<Record<string, string>>): string {
  return Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v.replaceAll("<", "\\3c ")};`)
    .join("\n")
}

function buildInjectedHead(theme: FrameTheme): string {
  const varsCss = cssVarsBlock(theme.vars)
  const darkClass = theme.dark
    ? `document.documentElement.classList.add("dark");`
    : `document.documentElement.classList.remove("dark");`
  return [
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    `<style data-workbench-theme>
:root {
${varsCss}
}
html, body {
  background: var(--background, var(--paper, Canvas));
  color: var(--foreground, var(--ink, CanvasText));
  font-family: var(--font-sans, system-ui, -apple-system, sans-serif);
}
</style>`,
    `<script data-workbench-theme-sync>
(function () {
  ${darkClass}
  window.addEventListener("message", function (ev) {
    var d = ev && ev.data;
    if (ev.source !== parent || !d || d.type !== "workbench:theme") return;
    document.documentElement.classList.toggle("dark", Boolean(d.dark));
    if (d.vars && typeof d.vars === "object") {
      var root = document.documentElement.style;
      for (var k in d.vars) {
        if (Object.prototype.hasOwnProperty.call(d.vars, k)) {
          root.setProperty(k, d.vars[k]);
        }
      }
    }
  });
})();
</script>`,
  ].join("\n")
}

/** Establish policy before any document bytes. The browser parses the rest. */
export function buildSandboxedHtml(html: string, theme: FrameTheme): string {
  return `<!doctype html><meta charset="utf-8">${buildInjectedHead(theme)}\n${html}`
}
