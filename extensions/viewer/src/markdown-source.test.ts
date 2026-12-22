import { Fragment, Slice } from "prosemirror-model"
import { expect, it } from "vitest"
import { readMarkdown } from "./markdown-source.ts"

it("keeps unrelated Markdown verbatim when a Prose heading changes", () => {
  const remainder = [
    "",
    "",
    "*   Item with a [reference][example].",
    "",
    "[example]: ./notes.md",
    "",
    "| Name | Value |",
    "| --- | --- |",
    "| One | Two |",
    "",
    "<details><summary>More</summary></details>",
    "",
    "![Diagram](https://example.com/diagram.png)",
    "",
  ].join("\n")
  const markdown = readMarkdown("# Draft" + remainder)
  const heading = markdown.doc.firstChild!
  expect(heading.type.name).toBe("heading")
  const text = heading.type.schema.text("Ready")
  const edited = markdown.doc.replace(
    1,
    6,
    new Slice(Fragment.from(text), 0, 0)
  )
  expect(markdown.write(edited)).toBe("# Ready" + remainder)
})

it("keeps a soft break, emphasis and a link in an edited paragraph", () => {
  const markdown = readMarkdown("Draft\n**bold** and [next](./next.md).\n")
  const text = markdown.doc.type.schema.text("Ready")
  const edited = markdown.doc.replace(
    1,
    6,
    new Slice(Fragment.from(text), 0, 0)
  )
  expect(markdown.write(edited)).toBe(
    "Ready\n**bold** and [next](./next.md).\n"
  )
})
