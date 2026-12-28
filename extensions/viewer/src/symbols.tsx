import { FileCode } from "lucide-react"

const isHtml = (path: string) => /\.html?$/i.test(path)

/** A symbol for a document's type: Markdown's mark, or a page of code. */
export function DocumentSymbol({ path }: { readonly path: string }) {
  if (isHtml(path))
    return (
      <FileCode
        aria-hidden
        data-document-type="html"
        className="size-4 text-straw"
      />
    )
  return (
    <svg
      aria-hidden
      data-document-type="markdown"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      className="size-4 text-indigo"
    >
      <path d="M3 18V6l5 6 5-6v12M19 6v11M16 14.5l3 3 3-3" />
    </svg>
  )
}
