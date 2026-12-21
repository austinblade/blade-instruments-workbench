/** The id of the Files list's option at `i`, for the field's active one. */
export const fileOptionId = (i: number) => `composer-file-${i}`

/**
 * The Project Files a mention I am writing could be, best match first,
 * above the Composer. The field keeps the focus: it says which file is
 * highlighted, and its keys move and choose.
 */
export function FilesList({
  files,
  highlighted,
  highlight,
  choose,
}: {
  files: string[]
  highlighted: number
  highlight: (at: number) => void
  choose: (path: string) => void
}) {
  return (
    <div
      role="listbox"
      id="composer-files"
      aria-label="Files"
      className="absolute inset-x-0 bottom-full z-10 mb-1 max-h-96 overflow-y-auto border bg-background py-1"
    >
      <div
        aria-hidden
        className="px-3 py-1 font-pixel text-pixel-label text-muted-foreground uppercase"
      >
        Files
      </div>
      {files.map((path, i) => {
        const slash = path.lastIndexOf("/") + 1
        return (
          <div
            key={path}
            role="option"
            id={fileOptionId(i)}
            aria-selected={i === highlighted}
            data-path={path}
            // A press mustn't take the focus from the field.
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => highlight(i)}
            onClick={() => choose(path)}
            className="cursor-default truncate px-3 py-1 font-mono text-small aria-selected:bg-paper-well"
          >
            <span className="text-muted-foreground">
              {path.slice(0, slash)}
            </span>
            {path.slice(slash)}
          </div>
        )
      })}
    </div>
  )
}
