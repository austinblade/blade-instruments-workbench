import { Fragment } from "react"

import { tokenize, useHighlighter } from "@/lib/highlight"
import { syntaxClass } from "@/lib/syntax-theme"
import { cn } from "@/lib/utils"

import { CopyButton } from "./copy"

/**
 * A block of code in a Message: labelled with the language its fence
 * named, highlighted once that language's grammar is in (plain until then,
 * or for good if the Workbench doesn't know it), and copied whole. Long
 * lines scroll rather than wrap.
 */
export function CodeBlock({
  code,
  language,
}: {
  code: string
  language?: string
}) {
  return (
    <div data-code-block className="border bg-paper-well">
      <div className="flex h-8 items-center justify-between border-b pr-1 pl-3">
        <span className="font-pixel text-pixel-label text-muted-foreground uppercase">
          {language ?? "text"}
        </span>
        <CopyButton text={code} label="code" />
      </div>
      <Code code={code} language={language} className="px-4 py-3" />
    </div>
  )
}

/**
 * Code, highlighted once its language's grammar is in: plain until then,
 * or for good if the Workbench doesn't know it. `data-language` and
 * `data-highlighted` say which.
 */
export function Code({
  code,
  language,
  className,
}: {
  code: string
  language?: string
  className?: string
}) {
  const highlighter = useHighlighter(language)
  const tokens =
    highlighter && language
      ? tokenize(highlighter, code.split("\n"), language)
      : null
  return (
    <pre
      data-language={language}
      data-highlighted={tokens !== null}
      className={cn(
        "overflow-x-auto font-mono text-code ligatures-none",
        className
      )}
    >
      <code>
        {tokens
          ? tokens.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && "\n"}
                {line.map((token, j) => (
                  <span
                    key={j}
                    className={syntaxClass(token.color, token.fontStyle)}
                  >
                    {token.content}
                  </span>
                ))}
              </Fragment>
            ))
          : code}
      </code>
    </pre>
  )
}
