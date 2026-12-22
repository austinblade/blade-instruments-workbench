import { realpathSync } from "node:fs"
import path from "node:path"

export type ViewerDocumentKind = "markdown" | "html"
export type ViewerDocumentSource = "project" | "artifact"

export type ResolvedViewerPath = {
  readonly resolvedPath: string
  readonly displayPath: string
  readonly title: string
  readonly kind: ViewerDocumentKind
  readonly source: ViewerDocumentSource
}

const MARKDOWN_EXTS = new Set([".md", ".markdown"])
const HTML_EXTS = new Set([".html", ".htm"])

function relativeFile(root: string, candidate: string) {
  const rel = path.relative(root, candidate)
  if (
    !rel ||
    rel === ".." ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  )
    return undefined
  return rel
}

function refuseGit(filePath: string) {
  if (filePath.toLowerCase().split(path.sep).includes(".git"))
    throw new Error("The Viewer cannot open files inside .git.")
}

function classifyKind(filePath: string): ViewerDocumentKind {
  const ext = path.extname(filePath).toLowerCase()
  if (MARKDOWN_EXTS.has(ext)) return "markdown"
  if (HTML_EXTS.has(ext)) return "html"
  throw new Error(
    "Unsupported Viewer file type. Only markdown and HTML files are allowed."
  )
}

/** Resolve an existing file without letting its path leave its original root. */
export function resolveViewerPath(
  requestedPath: string,
  projectPath: string,
  artifactsDir: string
): ResolvedViewerPath {
  if (!requestedPath.trim()) throw new Error("Viewer path must not be empty.")
  const roots = [
    { source: "artifact" as const, directory: artifactsDir },
    { source: "project" as const, directory: projectPath },
  ]
  const target = path.resolve(projectPath, requestedPath)
  for (const { source, directory } of roots) {
    const rel = relativeFile(directory, target)
    if (!rel) continue
    refuseGit(rel)
    classifyKind(rel)
    const root = realpathSync(directory)
    const resolvedPath = realpathSync(target)
    const realRel = relativeFile(root, resolvedPath)
    if (!realRel) break
    refuseGit(realRel)
    return {
      resolvedPath,
      displayPath:
        source === "project"
          ? realRel.split(path.sep).join("/")
          : path.join(directory, realRel),
      title: path.basename(resolvedPath),
      kind: classifyKind(realRel),
      source,
    }
  }
  throw new Error("Viewer path is outside the Project and Session Artifacts.")
}
