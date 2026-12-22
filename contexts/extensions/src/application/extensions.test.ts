import { describe, expect, it } from "vitest"

import type {
  ExtensionHostContext,
  ExtensionHostPart,
} from "@workbench/extension-api"

import { createExtensions } from "./extensions.ts"
import type { ExtensionSettingsStore } from "./ports/index.ts"

function memoryStore(): ExtensionSettingsStore {
  const map = new Map<string, Record<string, boolean>>()
  return {
    async read(project) {
      return map.get(project) ?? {}
    },
    async write(project, id, enabled) {
      map.set(project, { ...map.get(project), [id]: enabled })
    },
  }
}

const dummyExt: ExtensionHostPart = {
  manifest: {
    id: "viewer",
    name: "Viewer",
    description: "View docs",
    enabledByDefault: true,
    views: [{ id: "viewer", label: "Viewer" }],
    tools: [
      {
        name: "open_viewer",
        label: "Open Viewer",
        description: "Open a file",
        parameters: { type: "object" },
      },
    ],
  },
  async callTool(call, host) {
    host.openView(call.sessionId, "viewer", call.input)
    return { text: `opened ${String(call.input.path)}` }
  },
  async handleRequest(action, payload) {
    return { action, payload }
  },
}

const hostCtx: ExtensionHostContext = {
  openView() {},
  emit() {},
}

describe("createExtensions", () => {
  it("resolves default enabled state and per-Project overrides", async () => {
    const ext = createExtensions({
      extensions: [dummyExt],
      store: memoryStore(),
    })
    const initial = await ext.list("/proj/a")
    expect(initial[0]?.enabled).toBe(true)
    expect((await ext.toolsFor("/proj/a")).tools.map((t) => t.name)).toEqual([
      "open_viewer",
    ])

    await ext.setEnabled("/proj/a", "viewer", false)
    expect((await ext.list("/proj/a"))[0]?.enabled).toBe(false)
    expect((await ext.toolsFor("/proj/a")).tools).toEqual([])
    // Other projects remain unaffected.
    expect((await ext.list("/proj/b"))[0]?.enabled).toBe(true)
  })

  it("routes Agent Tool calls and Web requests to the owning Extension", async () => {
    const opened: unknown[] = []
    const ext = createExtensions({
      extensions: [dummyExt],
      store: memoryStore(),
    })
    const result = await ext.callTool(
      {
        sessionId: "s1",
        project: "/proj/a",
        projectPath: "/proj/a",
        artifactsDir: "/state/artifacts/s1",
        toolName: "open_viewer",
        input: { path: "README.md" },
      },
      {
        openView: (s, v, p) => opened.push({ s, v, p }),
        emit() {},
      }
    )
    expect(result.text).toBe("opened README.md")
    expect(opened).toEqual([{ s: "s1", v: "viewer", p: { path: "README.md" } }])

    const req = await ext.request(
      "viewer",
      "read",
      { path: "README.md" },
      {
        clientId: "c1",
        sessionId: "s1",
        project: "/proj/a",
        projectPath: "/proj/a",
        artifactsDir: "/state/artifacts/s1",
      },
      hostCtx
    )
    expect(req).toEqual({ action: "read", payload: { path: "README.md" } })
  })

  it("refuses unknown Extensions and unknown Agent Tools", async () => {
    const ext = createExtensions({
      extensions: [dummyExt],
      store: memoryStore(),
    })
    await expect(ext.setEnabled("/proj/a", "missing", true)).rejects.toThrow(
      /Unknown Extension/
    )
    const missingTool = await ext.callTool(
      {
        sessionId: "s1",
        project: "/proj/a",
        projectPath: "/proj/a",
        artifactsDir: "/state/artifacts/s1",
        toolName: "nope",
        input: {},
      },
      hostCtx
    )
    expect(missingTool.isError).toBe(true)
  })
})
