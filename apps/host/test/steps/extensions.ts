import { mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect } from "vitest"
import type { ExtensionInfo } from "@workbench/host-api"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

const project = "~/dev/tally"
const viewer = "viewer"
let listed: ExtensionInfo[]
let first: string
let artifact: string
let opened: unknown
let changed: unknown
let refused: { path: string; error: unknown } | undefined

async function open(p: string) {
  world().project(p)
  const client = await world().mine()
  world().sessionId = await client.open(p)
  return world().session()
}

function file(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

async function ask(action: string, path: string) {
  return (await world().mine()).extensionRequest(
    world().session(),
    viewer,
    action,
    { path }
  )
}

async function invoke(name: string, path: string) {
  opened = undefined
  const client = await world().mine()
  const off = client.onViewOpened((event) => {
    opened = event
  })
  try {
    const result = await world().runtime.invokeTool(world().session(), name, {
      path,
    })
    expect(result.isError, result.text).not.toBe(true)
    await client.listSessions()
  } finally {
    off()
  }
}

export const extensionSteps: Steps = (step) => {
  step(
    "a Host with the {string} Extension registered and on by default",
    async () => {
      await world().started()
    }
  )
  step("a Client lists Extensions for {string}", async (p: string) => {
    world().project(p)
    listed = await (await world().mine()).listExtensions(p)
  })
  step("{string} is Enabled for {string}", (id: string) => {
    expect(listed).toContainEqual(
      expect.objectContaining({ id, enabled: true })
    )
  })
  step("{string} is disabled for {string}", (id: string) => {
    expect(listed).toContainEqual(
      expect.objectContaining({ id, enabled: false })
    )
  })
  step(
    "opening a Session in {string} gives its Agent the {string} tool",
    async (p: string, name: string) => {
      expect(
        world()
          .runtime.offeredTools.get(await open(p))
          ?.map((t) => t.name)
      ).toContain(name)
    }
  )
  step("a Session is open in {string}", async (p: string) => {
    first = await open(p)
  })
  step(
    "a Client disables {string} for {string}",
    async (id: string, p: string) => {
      world().project(p)
      await (await world().mine()).setExtensionEnabled(p, id, false)
    }
  )
  step("a second Session opens in {string}", open)
  step("the first Session still has the {string} tool", (name: string) => {
    expect(
      world()
        .runtime.offeredTools.get(first)
        ?.map((t) => t.name)
    ).toContain(name)
  })
  step("the second Session does not have the {string} tool", (name: string) => {
    expect(
      world()
        .runtime.offeredTools.get(world().session())
        ?.map((t) => t.name)
    ).not.toContain(name)
  })
  step("the Viewer is asked to read {string}", async (path: string) => {
    const p = project
    file(world().path("~/dev/secret.md"), "private")
    file(join(world().path(p), ".git/config"), "private")
    file(join(world().path(p), "src/index.ts"), "source")
    refused = undefined
    try {
      await ask("read", path)
    } catch (error) {
      refused = { path, error }
    }
  })
  step(
    "a Session in {string} with a file {string} containing {string}",
    async (p: string, path: string, content: string) => {
      await open(p)
      file(join(world().path(p), path), content)
    }
  )
  step(
    "a Session in {string} with an artifact {string} containing {string}",
    async (p: string, path: string, content: string) => {
      const id = await open(p)
      artifact = join(world().stateDir, "artifacts", id, path)
      file(artifact, content)
      artifact = realpathSync(artifact)
    }
  )
  step("the Session's Agent calls {string} with path {string}", invoke)
  step(
    "the Session's Agent calls {string} with that artifact path",
    (name: string) => invoke(name, artifact)
  )
  step(
    "the Session emits a view opened event for {string} with {string}",
    (viewId: string, path: string) => {
      expect(opened).toMatchObject({
        sessionId: world().session(),
        viewId,
        payload: { path },
      })
    }
  )
  step(
    "the Viewer reads {string} as markdown containing {string}",
    async (path: string, content: string) => {
      expect(await ask("read", path)).toMatchObject({
        kind: "markdown",
        content,
      })
    }
  )
  step(
    "the Viewer reads that artifact as html containing {string}",
    async (content: string) => {
      expect(await ask("read", artifact)).toMatchObject({
        kind: "html",
        source: "artifact",
        content,
      })
    }
  )
  step("the Viewer refuses the request for {string}", (path: string) => {
    expect(refused).toMatchObject({ path, error: expect.any(Error) })
  })
  step("a Client is watching {string} in the Viewer", async (path: string) => {
    changed = undefined
    const client = await world().mine()
    client.onExtensionEvent((event) => {
      changed = event
    })
    await ask("watch", path)
  })
  step("{string} is rewritten to {string}", (path: string, content: string) => {
    file(join(world().path(project), path), content)
  })
  step(
    "the Viewer notifies the Client that {string} changed",
    async (path: string) => {
      await expect
        .poll(() => changed)
        .toMatchObject({ event: "document_changed", payload: { path } })
    }
  )
}
