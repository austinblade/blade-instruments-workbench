import type { Command, ExtensionInfo, HostMessage } from "@workbench/host-api"

import { FakeDesigns } from "./fake-designs"

const DESIGN_FOLDER = {
  key: "folder",
  label: "Design folder",
  description:
    "Where this Project keeps its Designs, inside the Project so they can be committed. Undo history stays in the Host's State Dir.",
  kind: "project-folder" as const,
  default: ".agents/designs",
}

/** The Extensions this Host has, as their Manifests declare them. */
const EXTENSIONS = [
  {
    id: "viewer",
    name: "Viewer",
    enabledByDefault: true,
    description: "Render documents in the Canvas.",
    tools: ["open_viewer"],
    views: [{ id: "viewer", label: "Viewer" }],
    settings: [],
  },
  {
    id: "design-board",
    name: "Design board",
    enabledByDefault: true,
    description:
      "The Agent designs screens as live HTML Artboards in the Canvas, which you can pan, present, tweak and comment on.",
    tools: ["design"],
    views: [{ id: "board", label: "Design" }],
    settings: [DESIGN_FOLDER],
  },
  {
    id: "browser",
    name: "Browser",
    enabledByDefault: true,
    description: "A web page beside the conversation.",
    tools: ["browser_navigate"],
    views: [{ id: "page", label: "Browser" }],
    settings: [],
  },
]

/** A folder inside the Project, as the Host's Settings take it (contexts/extensions). */
function projectFolder(value: string): string {
  const trimmed = value.trim()
  const parts = trimmed
    .replaceAll("\\", "/")
    .split("/")
    .filter((part) => part !== "" && part !== ".")
  if (trimmed.startsWith("/") || /^[a-zA-Z]:/.test(trimmed))
    throw new Error("A folder inside the Project, as a relative path.")
  if (parts.length === 0)
    throw new Error("A folder inside the Project, not the Project itself.")
  if (parts.includes(".."))
    throw new Error("A folder inside the Project, without “..”.")
  if (parts[0] === ".git")
    throw new Error("A folder inside the Project, outside .git.")
  return parts.join("/")
}

export class FakeExtensions {
  private readonly enabled = new Map<string, boolean>()
  private readonly chosen = new Map<string, string>()
  private readonly documents = new Map<string, string>()
  private readonly watched = new Set<string>()
  private readonly resolve: (path: string) => string
  private readonly send: (message: HostMessage) => void
  /** The Design Board's Host Part. */
  readonly designs: FakeDesigns

  constructor(
    resolve: (path: string) => string,
    send: (message: HostMessage) => void,
    projectOf: (sessionId: string) => string
  ) {
    this.resolve = resolve
    this.send = send
    this.designs = new FakeDesigns(send, projectOf, (project) =>
      this.setting(project, "design-board", "folder")
    )
  }

  private setting(project: string, id: string, key: string) {
    const declared = EXTENSIONS.find((e) => e.id === id)?.settings
    return (
      this.chosen.get(JSON.stringify([project, id, key])) ??
      declared?.find((s) => s.key === key)?.default ??
      ""
    )
  }

  private infos(project: string): ExtensionInfo[] {
    return EXTENSIONS.map((e) => ({
      ...e,
      enabled:
        this.enabled.get(JSON.stringify([project, e.id])) ?? e.enabledByDefault,
      settings: e.settings.map((s) => ({
        ...s,
        value: this.setting(project, e.id, s.key),
      })),
    }))
  }

  offered(project: string) {
    return this.infos(this.resolve(project))
      .filter((e) => e.enabled)
      .map((e) => e.id)
  }

  setEnabled(path: string, extensionId: string, enabled: boolean) {
    const project = this.resolve(path)
    this.enabled.set(JSON.stringify([project, extensionId]), enabled)
    return this.changed(project)
  }

  private changed(project: string) {
    const extensions = this.infos(project)
    this.send({ type: "extensions_changed", project, extensions })
    return extensions
  }

  /** The Host asks for an Extension's View to be opened. */
  openView(sessionId: string, extensionId: string, viewId: string) {
    this.send({ type: "view_opened", sessionId, extensionId, viewId })
  }

  /** The Session's Agent does `text` on its Page, until told otherwise. */
  browsing(sessionId: string, text?: string) {
    this.send({
      type: "extension_event",
      sessionId,
      extensionId: "browser",
      event: "doing",
      payload: { text },
    })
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
        return { extensions: this.infos(this.resolve(command.project)) }
      case "set_extension_enabled":
        return {
          extensions: this.setEnabled(
            command.project,
            command.extensionId,
            command.enabled
          ),
        }
      case "set_extension_setting": {
        const project = this.resolve(command.project)
        const key = JSON.stringify([project, command.extensionId, command.key])
        if (command.value === null) this.chosen.delete(key)
        else this.chosen.set(key, projectFolder(command.value))
        return { extensions: this.changed(project) }
      }
      case "extension_request":
        return {
          result:
            command.extensionId === "design-board"
              ? this.designs.request(
                  command.sessionId,
                  command.action,
                  command.payload as Record<string, unknown> | undefined
                )
              : this.request(command),
        }
    }
  }

  private request({
    sessionId,
    action,
    payload,
  }: Extract<Command, { type: "extension_request" }>) {
    if (action === "doing") return {}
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
