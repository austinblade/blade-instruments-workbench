import { isValidElement, type ComponentProps, type ReactNode } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

import { CodeBlock } from "./code-block"

/*
 * What the Agent writes, read as markdown: GitHub's, with tables. The
 * Blade Instruments `.doc` styles set the Prose; a Transcript's headings
 * are a size smaller than a document's, so it classes them, while Prose
 * leaves h2 and h3 unclassed for `.doc` to style. HTML in it is shown as
 * it was written, never run (react-markdown's own way, without rehype-raw),
 * and a link opens outside the Workbench.
 */

const heading = "text-body font-medium"

const COMPONENTS: Components = {
  a: ({ node: _node, ...props }) => (
    <a {...props} target="_blank" rel="noreferrer" />
  ),
  pre: ({ children }) => fence(children),
}

const TRANSCRIPT_HEADINGS: Components = {
  h1: (props) => <h3 className={heading} {...props} />,
  h2: (props) => <h3 className={heading} {...props} />,
  h3: (props) => <h3 className={heading} {...props} />,
  h4: (props) => <h4 className="text-small font-medium" {...props} />,
  h5: (props) => <h5 className="text-small font-medium" {...props} />,
  h6: (props) => <h6 className="text-small font-medium" {...props} />,
}

/* `.doc` styles h2 and h3 itself; h1 is a page title upstream, so a
   document's own title takes the heading size here. */
const PROSE_HEADINGS: Components = {
  h1: (props) => <h1 className="text-heading font-medium" {...props} />,
  h4: (props) => <h4 className={heading} {...props} />,
  h5: (props) => <h5 className={heading} {...props} />,
  h6: (props) => <h6 className={heading} {...props} />,
}

/** A fenced block's code and language, from the `code` inside its `pre`. */
function fence(children: ReactNode) {
  if (!isValidElement<ComponentProps<"code">>(children))
    return <pre>{children}</pre>
  const { className, children: code } = children.props
  const language = /language-(\S+)/.exec(className ?? "")?.[1]
  return (
    <CodeBlock
      code={String(code ?? "").replace(/\n$/, "")}
      language={language}
    />
  )
}

export function Markdown({
  text,
  prose,
  onNavigate,
}: {
  text: string
  /** Set as Prose (apps/web/CONTEXT.md): document-sized, for the Viewer. */
  prose?: boolean
  onNavigate?: (href: string) => boolean
}) {
  const base: Components = {
    ...COMPONENTS,
    ...(prose ? PROSE_HEADINGS : TRANSCRIPT_HEADINGS),
  }
  const components: Components = !onNavigate
    ? base
    : {
        ...base,
        a: ({ node: _node, href, ...props }) => (
          <a
            {...props}
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => {
              if (href && onNavigate(href)) event.preventDefault()
            }}
          />
        ),
        // A viewed local document must not load images or disclose its contents over the network.
        img: ({ alt }) => <span>{alt}</span>,
      }
  return (
    <div data-markdown className="doc wrap-break-word">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  )
}
