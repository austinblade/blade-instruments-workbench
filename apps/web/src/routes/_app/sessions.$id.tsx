import { createFileRoute } from "@tanstack/react-router"

import type { ExtensionWebViewProps } from "@workbench/extension-api"
import { SessionDocument } from "@/modules/conversation"
import { Markdown } from "@/modules/conversation/markdown"
import { ExtensionViews } from "@/modules/extensions/extension-views"

const renderMarkdown: ExtensionWebViewProps["renderMarkdown"] = (
  text,
  options
) => (
  <Markdown
    text={text}
    prose={options?.prose}
    onNavigate={options?.onNavigate ?? (() => false)}
  />
)

export const Route = createFileRoute("/_app/sessions/$id")({
  component: function OpenSession() {
    const { id } = Route.useParams()
    // Keyed, so another Session is a fresh Document, not this one's state.
    return (
      <>
        <SessionDocument key={id} sessionId={id} />
        <ExtensionViews sessionId={id} renderMarkdown={renderMarkdown} />
      </>
    )
  },
})
