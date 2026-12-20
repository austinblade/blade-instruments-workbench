import { createReadStream, statSync } from "node:fs"
import type { ServerResponse } from "node:http"
import { extname, join, normalize, sep } from "node:path"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

const isFile = (path: string) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * Serve the built Workbench from `webDir`: a file if there is one, a 404 for
 * a missing file (a stale hashed chunk must fail loudly, not get the shell),
 * and the shell for every other path, which is a client route.
 */
export function serveWorkbench(
  webDir: string,
  pathname: string,
  res: ServerResponse
) {
  const file = normalize(join(webDir, decodeURIComponent(pathname)))
  if (file.startsWith(webDir + sep) && isFile(file)) {
    const immutable = pathname.startsWith("/assets/")
    return send(file, res, immutable)
  }
  if (extname(pathname)) return void res.writeHead(404).end("not found")
  const shell = join(webDir, "index.html")
  if (!isFile(shell)) return void res.writeHead(503).end("workbench not built")
  send(shell, res, false)
}

/** A read error ends one response, never the Host. */
function send(file: string, res: ServerResponse, immutable: boolean) {
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": immutable
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  })
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res)
}
