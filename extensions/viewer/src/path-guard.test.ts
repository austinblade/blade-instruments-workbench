import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { resolveViewerPath } from "./path-guard.ts"

const dirs: string[] = []
function mkTmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wb-viewer-guard-"))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

describe("resolveViewerPath", () => {
  it("allows markdown and html inside the Project and Artifacts", () => {
    const root = mkTmp()
    const project = path.join(root, "proj")
    const artifacts = path.join(root, "artifacts")
    fs.mkdirSync(path.join(project, "docs"), { recursive: true })
    fs.mkdirSync(artifacts, { recursive: true })
    fs.writeFileSync(path.join(project, "docs/notes.md"), "# Hi")
    fs.writeFileSync(path.join(artifacts, "summary.html"), "<h1>Done</h1>")

    const md = resolveViewerPath("docs/notes.md", project, artifacts)
    expect(md.kind).toBe("markdown")
    expect(md.source).toBe("project")
    expect(md.displayPath).toBe("docs/notes.md")
    expect(md.title).toBe("notes.md")

    const html = resolveViewerPath(
      path.join(artifacts, "summary.html"),
      project,
      artifacts
    )
    expect(html.kind).toBe("html")
    expect(html.source).toBe("artifact")
    expect(html.title).toBe("summary.html")
  })

  it("refuses traversal, symlink escapes, .git, and unsupported types", () => {
    const root = mkTmp()
    const project = path.join(root, "proj")
    const artifacts = path.join(root, "artifacts")
    fs.mkdirSync(path.join(project, ".git"), { recursive: true })
    fs.mkdirSync(artifacts, { recursive: true })
    const outside = path.join(root, "secret.md")
    fs.writeFileSync(outside, "secret")
    fs.symlinkSync(outside, path.join(project, "link.md"))

    expect(() => resolveViewerPath("../secret.md", project, artifacts)).toThrow(
      /outside/
    )
    expect(() => resolveViewerPath("link.md", project, artifacts)).toThrow(
      /outside/
    )
    expect(() => resolveViewerPath(".git/config", project, artifacts)).toThrow(
      /\.git/
    )
    expect(() =>
      resolveViewerPath(".git/README.md", project, artifacts)
    ).toThrow(/\.git/)
    expect(() => resolveViewerPath("src/index.ts", project, artifacts)).toThrow(
      /Unsupported/
    )
  })
})
