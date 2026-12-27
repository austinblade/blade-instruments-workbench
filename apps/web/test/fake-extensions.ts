import type { Command, ExtensionInfo, HostMessage } from "@workbench/host-api"

export class FakeExtensions {
  private readonly enabled = new Map<string, boolean>()
  private readonly documents = new Map<string, string>()
  private readonly watched = new Set<string>()
  private readonly resolve: (path: string) => string
  private readonly send: (message: HostMessage) => void

  constructor(
    resolve: (path: string) => string,
    send: (message: HostMessage) => void
  ) {
    this.resolve = resolve
    this.send = send
  }

  private info(project: string): ExtensionInfo {
    return {
      id: "viewer",
      name: "Viewer",
      enabledByDefault: true,
      description: "Render documents in the Canvas.",
      tools: ["open_viewer"],
      views: [{ id: "viewer", label: "Viewer" }],
      enabled: this.enabled.get(project) ?? true,
      settings: [],
    }
  }

  offered(project: string) {
    return this.info(this.resolve(project)).enabled ? ["viewer"] : []
  }

  setEnabled(path: string, enabled: boolean) {
    const project = this.resolve(path)
    this.enabled.set(project, enabled)
    const extensions = [this.info(project)]
    this.send({ type: "extensions_changed", project, extensions })
    return extensions
  }

  open(sessionId: string, path: string, content: string) {
    this.documents.set(JSON.stringify([sessionId, path]), content)
    this.send({
      type: "view_opened",
      sessionId,
      extensionId: "viewer",
      viewId: "viewer",
      payload: { path },
    })
  }

  change(sessionId: string, path: string, content: string) {
    const key = JSON.stringify([sessionId, path])
    this.documents.set(key, content)
    if (this.watched.has(key))
      this.send({
        type: "extension_event",
        sessionId,
        extensionId: "viewer",
        event: "document_changed",
        payload: { path },
      })
  }

  run(command: Command) {
    switch (command.type) {
      case "list_extensions":
        return { extensions: [this.info(this.resolve(command.project))] }
      case "set_extension_enabled":
        return { extensions: this.setEnabled(command.project, command.enabled) }
      case "extension_request":
        return { result: this.request(command) }
    }
  }

  private request({
    sessionId,
    action,
    payload,
  }: Extract<Command, { type: "extension_request" }>) {
    const path = (payload as { path: string }).path
    const key = JSON.stringify([sessionId, path])
    if (action === "watch") {
      this.watched.add(key)
      return { path }
    }
    if (action === "unwatch") {
      this.watched.delete(key)
      return {}
    }
    const content = this.documents.get(key)
    if (content === undefined) throw new Error("No document")
    const document = (text: string) => ({
      path,
      title: path.split("/").at(-1),
      kind: path.endsWith(".html") ? "html" : "markdown",
      source: "project",
      content: text,
      revision: text,
    })
    if (action === "save") {
      const draft = payload as { content: string; revision: string }
      if (draft.revision !== content)
        return { status: "conflict", document: document(content) }
      this.change(sessionId, path, draft.content)
      return { status: "saved", document: document(draft.content) }
    }
    return document(content)
  }
}
