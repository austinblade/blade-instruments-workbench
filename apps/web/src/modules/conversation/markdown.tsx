import { isValidElement, type ComponentProps, type ReactNode } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

import { CodeBlock } from "./code-block"

/*
 * What the Agent writes, read as markdown: GitHub's, with tables. The
 * Blade Instruments `.doc` styles set the prose; a Transcript's headings
 * are a size smaller than a document's. HTML in it is shown as it was
 * written, never run (react-markdown's own way, without rehype-raw), and a
 * link opens outside the Workbench.
 */

const heading = "text-body font-medium"

const COMPONENTS: Components = {
  h1: (props) => <h3 className={heading} {...props} />,
  h2: (props) => <h3 className={heading} {...props} />,
  h3: (props) => <h3 className={heading} {...props} />,
  h4: (props) => <h4 className="text-small font-medium" {...props} />,
  h5: (props) => <h5 className="text-small font-medium" {...props} />,
  h6: (props) => <h6 className="text-small font-medium" {...props} />,
  a: ({ node: _node, ...props }) => (
    <a {...props} target="_blank" rel="noreferrer" />
  ),
  pre: ({ children }) => fence(children),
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

export function Markdown({ text }: { text: string }) {
  return (
    <div data-markdown className="doc">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  )
}
