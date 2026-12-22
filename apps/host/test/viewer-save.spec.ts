import {
  link,
  mkdir,
  readFile,
  realpath,
  rename,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises"
import { join } from "node:path"

import { afterEach, beforeEach, expect, test } from "vitest"

import { World } from "./world.ts"

let world: World
beforeEach(() => {
  world = new World()
})
afterEach(() => world.end())

async function openViewer() {
  const project = world.project("~/dev/tally")
  const client = await world.mine()
  const session = await client.open(project)
  const read = async (path: string) => {
    const document = await client.extensionRequest(session, "viewer", "read", {
      path,
    })
    if (
      !document ||
      typeof document !== "object" ||
      !("revision" in document) ||
      typeof document.revision !== "string" ||
      document.revision.length === 0
    )
      throw new Error("The Viewer did not return a document revision")
    return { ...document, revision: document.revision }
  }
  const save = (path: string, content: string, revision: string) =>
    client.extensionRequest(session, "viewer", "save", {
      path,
      content,
      revision,
    })
  return { project, session, read, save }
}

test("the Viewer saves source and returns a new revision of the whole document", async () => {
  const { project, read, save } = await openViewer()
  await writeFile(join(project, "notes.md"), "# Original\n")
  const original = await read("notes.md")

  const result = await save("notes.md", "# Edit\n", original.revision)
  const saved = await read("notes.md")
  expect(result).toEqual({ status: "saved", document: saved })
  expect(saved).toEqual({
    path: "notes.md",
    title: "notes.md",
    kind: "markdown",
    source: "project",
    content: "# Edit\n",
    revision: expect.any(String),
  })
  expect(saved.revision).not.toBe(original.revision)
})

test("an Agent edit wins over a stale Viewer draft", async () => {
  const { project, read, save } = await openViewer()
  const file = join(project, "notes.md")
  await writeFile(file, "# Original\n")
  const original = await read("notes.md")
  await writeFile(file, "# By Agent\n")

  const result = await save("notes.md", "# My draft\n", original.revision)
  const current = await read("notes.md")
  expect(result).toEqual({ status: "conflict", document: current })
  expect(current).toMatchObject({ content: "# By Agent\n" })
})

test("the same file bytes in a replacement are still a different revision", async () => {
  const { project, read, save } = await openViewer()
  const file = join(project, "notes.md")
  const replacement = join(project, "replacement.md")
  await writeFile(file, "# Original\n")
  const original = await read("notes.md")
  await writeFile(replacement, "# Original\n")
  await rename(replacement, file)

  const result = await save("notes.md", "# My draft\n", original.revision)
  const current = await read("notes.md")
  expect(result).toEqual({ status: "conflict", document: current })
  expect(current.revision).not.toBe(original.revision)
  expect(current).toMatchObject({ content: "# Original\n" })
})

test("only one Client can save a given revision, even through path aliases", async () => {
  const { project, session, read, save } = await openViewer()
  const file = join(project, "notes.md")
  await writeFile(file, "# Original\n")
  await symlink(file, join(project, "alias.md"))
  const original = await read("notes.md")
  const other = await world.connect()
  const results = await Promise.all([
    save("notes.md", "# First draft\n", original.revision),
    other.extensionRequest(session, "viewer", "save", {
      path: "alias.md",
      content: "# Second draft\n",
      revision: original.revision,
    }),
  ])

  const current = await read("notes.md")
  expect(results).toEqual(
    expect.arrayContaining([
      { status: "saved", document: current },
      { status: "conflict", document: current },
    ])
  )
  expect(current).toMatchObject({
    content: expect.stringMatching(/^# (First|Second) draft\n$/),
  })
})

test("a missing document is not recreated, and a symlink replacement cannot escape the Project", async () => {
  const { project, read, save } = await openViewer()
  const file = join(project, "notes.md")
  const outside = join(project, "..", "outside.md")
  await writeFile(outside, "Private")
  await writeFile(file, "# Original\n")
  const original = await read("notes.md")
  await unlink(file)

  await expect(
    save("notes.md", "# My draft\n", original.revision)
  ).rejects.toThrow()
  await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" })
  await symlink(outside, file)
  await expect(
    save("notes.md", "# My draft\n", original.revision)
  ).rejects.toThrow(/outside/)
  expect(await readFile(outside, "utf8")).toBe("Private")
})

test("the Viewer refuses a hard link to a file outside the Project", async () => {
  const { project, read, save } = await openViewer()
  const outside = join(project, "..", "outside.md")
  await writeFile(outside, "Private")
  await link(outside, join(project, "notes.md"))
  const original = await read("notes.md")

  await expect(
    save("notes.md", "# My draft\n", original.revision)
  ).rejects.toThrow(/hard link/)
  expect(await readFile(outside, "utf8")).toBe("Private")
  expect(await read("notes.md")).toEqual(original)
})

test("HTML in Session Artifacts is editable within the UTF-8 byte limit", async () => {
  const { session, read, save } = await openViewer()
  const artifacts = join(world.stateDir, "artifacts", session)
  await mkdir(artifacts, { recursive: true })
  const file = join(await realpath(artifacts), "preview.html")
  await writeFile(file, "<h1>Original</h1>")
  const original = await read(file)

  await expect(
    save(file, "é".repeat(512 * 1024 + 1), original.revision)
  ).rejects.toThrow(/1 MiB/)
  expect(await read(file)).toEqual(original)
  const result = await save(file, "<h1>Édité</h1>", original.revision)
  const current = await read(file)
  expect(result).toEqual({ status: "saved", document: current })
  expect(current).toMatchObject({
    kind: "html",
    source: "artifact",
    content: "<h1>Édité</h1>",
  })
})
