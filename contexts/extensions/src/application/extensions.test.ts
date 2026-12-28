import { describe, expect, it } from "vitest"

import type {
  ExtensionHostContext,
  ExtensionHostPart,
} from "@workbench/extension-api"

import { createExtensions } from "./extensions.ts"
import type {
  ExtensionSettingsStore,
  ExtensionValuesStore,
} from "./ports/index.ts"

function memoryValues(): ExtensionValuesStore {
  const map = new Map<string, Record<string, Record<string, string>>>()
  return {
    async read(project) {
      return map.get(project) ?? {}
    },
    async write(project, id, key, value) {
      const all = { ...map.get(project) }
      const mine = { ...all[id] }
      if (value === null) delete mine[key]
      else mine[key] = value
      map.set(project, { ...all, [id]: mine })
    },
  }
}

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
  ask: async () => undefined,
  seesImages: async () => false,
  browse: () => Promise.reject(new Error("No Browser here")),
}
const { signal } = new AbortController()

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
        dataDir: "/state/extensions/viewer",
        settings: {},
        runId: "r1",
        toolName: "open_viewer",
        input: { path: "README.md" },
      },
      { ...hostCtx, openView: (s, v, p) => opened.push({ s, v, p }) },
      signal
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
        dataDir: "/state/extensions/viewer",
        settings: {},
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
        dataDir: "/state/extensions/viewer",
        settings: {},
        runId: "r1",
        toolName: "nope",
        input: {},
      },
      hostCtx,
      signal
    )
    expect(missingTool.isError).toBe(true)
  })

  it("keeps a Project's Settings, each its default until chosen", async () => {
    const folders: ExtensionHostPart = {
      ...dummyExt,
      manifest: {
        ...dummyExt.manifest,
        id: "boards",
        tools: [],
        settings: [
          {
            key: "folder",
            label: "Folder",
            description: "Where boards go",
            kind: "project-folder",
            default: ".agents/boards",
          },
        ],
      },
    }
    const ext = createExtensions({
      extensions: [folders],
      store: memoryStore(),
      values: memoryValues(),
    })
    expect(await ext.settingsFor("/proj/a", "boards")).toEqual({
      folder: ".agents/boards",
    })
    const listed = await ext.setSetting(
      "/proj/a",
      "boards",
      "folder",
      "./mocks/"
    )
    expect(listed[0]?.settings).toEqual([
      expect.objectContaining({ key: "folder", value: "mocks" }),
    ])
    expect(await ext.settingsFor("/proj/b", "boards")).toEqual({
      folder: ".agents/boards",
    })
    await expect(
      ext.setSetting("/proj/a", "boards", "folder", "../elsewhere")
    ).rejects.toThrow(/inside the Project/)
    await ext.setSetting("/proj/a", "boards", "folder", null)
    expect(await ext.settingsFor("/proj/a", "boards")).toEqual({
      folder: ".agents/boards",
    })
  })
})
