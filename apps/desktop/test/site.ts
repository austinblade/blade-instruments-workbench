import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

/*
 * A small site for `@desktop` Scenarios of the Browser: a form that adds
 * an entry, in a frame of another origin too, and what a hostile page tries.
 */

const FORM = `<!doctype html><title>New entry</title>
<style>#cover{position:fixed;inset:0;background:#fff}</style>
<h1>Entries</h1>
<label>Name <input id="name"></label>
<label>Size <select id="size"><option>Small<option>Large</select></label>
<div id="slot"><button id="add" class="primary">Add entry</button></div>
<ul id="list"></ul>
<script>
  console.error("the form complains")
  window.deleted = 0
  add.onclick = (event) => {
    if (!event.isTrusted) return
    const item = document.createElement("li")
    item.textContent = "Entry added: " + document.getElementById("name").value + " " + size.value
    list.append(item)
  }
</script>`

const HOSTILE = `<!doctype html><title>Hostile</title>
<script>
  window.found = {
    bridge: typeof window.desktopBridge,
    node: typeof window.require + typeof window.process,
  }
  navigator.geolocation.getCurrentPosition(
    () => (found.location = "given"),
    (refused) => (found.location = refused.code === 1 ? "denied" : "failed")
  )
</script>`

const PAGES: Record<string, string> = {
  "/new": FORM,
  "/all": "<!doctype html><title>All entries</title><h1>All</h1>",
  "/hostile": HOSTILE,
}

export class Site {
  private server: Server | undefined
  origin = ""

  /** The address of the page `path`, once the site is up. */
  async at(path: string) {
    if (!this.server) {
      this.server = createServer((req, res) => {
        const body = PAGES[req.url ?? ""]
        const framed = req.url === "/framed"
        const { port } = this.server!.address() as AddressInfo
        // The same site by its other name: another origin, in a frame.
        const frame = `<!doctype html><title>Framed</title><p>Around</p><iframe style="margin:40px;width:600px;height:400px" src="http://localhost:${port}/new"></iframe>`
        res
          .writeHead(body || framed ? 200 : 404, {
            "content-type": "text/html",
          })
          .end(framed ? frame : (body ?? "Not found"))
      })
      const server = this.server
      await new Promise<void>((up) => server.listen(0, "127.0.0.1", up))
      const { port } = server.address() as AddressInfo
      this.origin = `http://127.0.0.1:${port}`
    }
    return `${this.origin}${path}`
  }

  close() {
    this.server?.closeAllConnections()
    this.server?.close()
  }
}
