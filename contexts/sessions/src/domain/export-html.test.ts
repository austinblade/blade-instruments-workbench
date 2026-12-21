import { emptyConversation, type Conversation } from "@workbench/host-api"
import { describe, expect, test } from "vitest"

import { exportSessionHtml } from "./export-html.ts"

describe("exportSessionHtml", () => {
  test("escapes HTML in title, project, prompts, thinking, tool calls, and replies", () => {
    const conversation: Conversation = {
      ...emptyConversation,
      model: {
        providerId: "anthropic",
        modelId: "claude-sonnet",
        thinking: "medium",
      },
      items: [
        {
          kind: "prompt",
          text: "Check <script>alert(1)</script>",
          attachments: [
            {
              id: "a1",
              name: "a&b.log",
              kind: "text",
              mimeType: "text/plain",
              size: 10,
            },
          ],
        },
        { kind: "thinking", id: "t1", text: "Looking at <b>x</b>" },
        {
          kind: "tool_call",
          id: "tc1",
          name: "edit",
          tool: "change",
          target: "src/a.ts",
          change: { path: "src/a.ts", patch: "-old\n+new" },
          state: "done",
        },
        { kind: "message", id: "m1", text: "Done & tested." },
        { kind: "stopped" },
      ],
    }
    const { filename, html } = exportSessionHtml({
      name: "Fix <XSS> & Escaping!",
      project: "/work/repo",
      conversation,
    })
    expect(filename).toBe("fix-xss-escaping.html")
    expect(html).toContain("<title>Fix &lt;XSS&gt; &amp; Escaping!</title>")
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;")
    expect(html).toContain("a&amp;b.log")
    expect(html).toContain("-old\n+new")
    expect(html).toContain("Done &amp; tested.")
    expect(html).toContain("Stopped")
  })

  test("falls back to session.html when unnamed or blank", () => {
    const { filename, html } = exportSessionHtml({
      name: null,
      project: "/work/repo",
      conversation: emptyConversation,
    })
    expect(filename).toBe("session.html")
    expect(html).toContain("<title>Session</title>")
  })
})
