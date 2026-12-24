import type { Conversation, ConversationItem } from "@workbench/host-api"

const ESCAPE: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPE[c]!)

const slug = (name: string | null) => {
  const cleaned = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${cleaned || "session"}.html`
}

const STYLES = `:root{--paper:#F3EEE2;--well:#E9E2D2;--ink:#2A2B38;--graphite:#66646C;--rule:#DCD5C5;--indigo:#4F6286;--vermilion:#AD4137}
@media (prefers-color-scheme:dark){:root{--paper:#1B1C19;--well:#252621;--ink:#ECE7D9;--graphite:#9A9A90;--rule:#32332E;--indigo:#9AAAD0;--vermilion:#E06A5C}}
*{box-sizing:border-box;margin:0;padding:0}
body{font:400 16px/24px system-ui,-apple-system,sans-serif;background:var(--paper);color:var(--ink);padding:32px 24px}
main{max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:24px}
header{border-bottom:1px solid var(--rule);padding-bottom:16px;display:flex;flex-direction:column;gap:4px}
header h1{font:500 20px/28px system-ui,-apple-system,sans-serif}
.meta{font:400 13px/20px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--graphite)}
.prompt{margin-left:48px;align-self:flex-end;border:1px solid var(--rule);background:var(--well);padding:12px 16px;white-space:pre-wrap}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.chip{font:400 12px/16px ui-monospace,monospace;border:1px solid var(--rule);background:var(--paper);color:var(--graphite);padding:2px 8px}
.message{white-space:pre-wrap}
details{border:1px solid var(--rule);background:var(--well);padding:8px 12px}
summary{cursor:pointer;font:400 13px/20px ui-monospace,monospace;color:var(--graphite)}
pre{margin-top:8px;overflow-x:auto;font:400 13px/20px ui-monospace,monospace;white-space:pre-wrap}
.marker{font:400 12px/16px ui-monospace,monospace;color:var(--graphite);text-transform:uppercase;letter-spacing:.04em}
.bad{color:var(--vermilion)}`

function renderPrompt(item: Extract<ConversationItem, { kind: "prompt" }>) {
  const chips = item.attachments?.length
    ? `<div class="chips">${item.attachments.map((a) => `<span class="chip">${esc(a.name)}</span>`).join("")}</div>`
    : ""
  return `<section class="prompt" data-item="prompt"><div>${esc(item.text)}</div>${chips}</section>`
}

function renderToolCall(
  item: Extract<ConversationItem, { kind: "tool_call" }>
) {
  const head = `${item.name}${item.target ? ` ${item.target}` : ""}`
  const code = item.exitCode !== undefined ? ` (exit ${item.exitCode})` : ""
  const body = item.change?.patch ?? item.output ?? ""
  const cls = item.state === "failed" ? ` class="bad"` : ""
  return `<details data-item="tool_call"><summary${cls}>${esc(head + code)}</summary>${body ? `<pre>${esc(body)}</pre>` : ""}</details>`
}

/** A Compaction's mark: "Compacted · 401k → 34k", as the Transcript's. */
function compacted(item: Extract<ConversationItem, { kind: "compaction" }>) {
  if (item.state === "compacting") return "Compacting"
  if (item.state === "failed") return "Couldn't compact"
  const k = (tokens: number) => `${Math.round(tokens / 1000)}k`
  return item.before !== undefined && item.after !== undefined
    ? `Compacted · ${k(item.before)} → ${k(item.after)}`
    : "Compacted"
}

function renderItem(item: ConversationItem): string {
  switch (item.kind) {
    case "prompt":
      return renderPrompt(item)
    case "message":
      return `<section class="message" data-item="message">${esc(item.text)}</section>`
    case "thinking":
      return `<details data-item="thinking"><summary>Thinking</summary><pre>${esc(item.text)}</pre></details>`
    case "tool_call":
      return renderToolCall(item)
    case "question": {
      const ans = item.answer ?? item.unanswered ?? ""
      return `<details data-item="question"><summary>Question: ${esc(item.title)}</summary>${ans ? `<pre>${esc(ans)}</pre>` : ""}</details>`
    }
    case "delegation":
      return `<details data-item="delegation"><summary>Delegated to ${item.subagents.map((s) => esc(s.agent)).join(", ")}</summary><pre>${esc(item.subagents.map((s) => `${s.agent}: ${s.brief}`).join("\n"))}</pre></details>`
    case "reports":
      return `<details data-item="reports"><summary>Subagents reported</summary><pre>${esc(item.text)}</pre></details>`
    case "compaction":
      return `<div class="marker" data-item="compaction">${esc(compacted(item))}</div>`
    case "stopped":
      return `<div class="marker" data-item="stopped">Stopped</div>`
    case "interrupted":
      return `<div class="marker" data-item="interrupted">Interrupted</div>`
  }
}

/** Export a Session's Conversation as one self-contained HTML document. */
export function exportSessionHtml({
  name,
  project,
  conversation,
}: {
  name: string | null
  project: string
  conversation: Conversation
}): { filename: string; html: string } {
  const title = name?.trim() || "Session"
  const model = conversation.model
    ? ` · ${conversation.model.providerId}/${conversation.model.modelId}`
    : ""
  const body = conversation.items.map(renderItem).join("\n")
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>${STYLES}</style>
</head>
<body>
<main>
<header>
<h1>${esc(title)}</h1>
<div class="meta">${esc(project)}${esc(model)}</div>
</header>
${body}
</main>
</body>
</html>
`
  return { filename: slug(name), html }
}
