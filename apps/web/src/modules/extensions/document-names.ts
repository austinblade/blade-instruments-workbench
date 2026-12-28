/**
 * What each document's Tab is called: its file's name, and for files that
 * share one, the nearest folders that tell them apart.
 */
export function documentNames(paths: readonly string[]): string[] {
  const files = paths.map((path) => {
    const folders = path.split("/").filter(Boolean)
    return { name: folders.pop() ?? path, folders }
  })
  return files.map((file) => {
    const rivals = files.filter(
      (other) => other !== file && other.name === file.name
    )
    if (!rivals.length) return file.name
    const nearest = (folders: readonly string[], depth: number) =>
      folders.slice(-depth).join("/")
    let depth = 1
    while (
      depth < file.folders.length &&
      rivals.some(
        (other) =>
          nearest(other.folders, depth) === nearest(file.folders, depth)
      )
    )
      depth++
    return `${file.name} ${nearest(file.folders, depth)}`.trim()
  })
}
