import { expect, test } from "vitest"

import { attach, describe } from "./attaching"

const text = (name: string, content: string, type = "") =>
  new File([content], name, { type })

test("a text file is attached by its type or its name, with its text in base64", async () => {
  const { attached, refused } = await attach([
    text("expected.csv", "date,amount", "text/csv"),
    text("Makefile", "all:"),
    text("src/export.ts", "export {}"),
  ])
  expect(refused).toBeUndefined()
  expect(
    attached.map((a) => [a.name, a.kind, a.mimeType, atob(a.data)])
  ).toEqual([
    ["expected.csv", "text", "text/csv", "date,amount"],
    ["Makefile", "text", "text/plain", "all:"],
    ["src/export.ts", "text", "text/plain", "export {}"],
  ])
})

test("a text file of 256 KB is attached, and one byte more isn't", async () => {
  const limit = 256 * 1024
  const { attached } = await attach([text("a.txt", "x".repeat(limit))])
  expect(attached).toHaveLength(1)
  const over = await attach([text("b.txt", "x".repeat(limit + 1))])
  expect(over.attached).toEqual([])
  expect(over.refused).toBe(
    "b.txt is 256 KB. Attach text files under 256 KB, or mention it with @."
  )
})

test("a file that is neither text nor an image isn't attached, and says why", async () => {
  const zip = new File(["PK"], "export.zip", { type: "application/zip" })
  const { attached, refused } = await attach([zip])
  expect(attached).toEqual([])
  expect(refused).toBe(
    "export.zip isn't a text file or an image, so it wasn't attached. Mention it with @ and the Agent can read it."
  )
})

test("a file named as text but holding a zero byte isn't text", async () => {
  const { attached, refused } = await attach([text("data.csv", "a\0b")])
  expect(attached).toEqual([])
  expect(refused).toMatch(/^data.csv isn't a text file or an image/)
})

test("an image is attached unless the model doesn't see images; what can be attached still is", async () => {
  const image = new File([new Uint8Array([1, 2, 3])], "a.png", {
    type: "image/png",
  })
  const sees = await attach([image], { name: "opus", images: true })
  expect(sees.attached[0]).toMatchObject({ kind: "image", data: "AQID" })
  const blind = await attach([image, text("b.txt", "b")], {
    name: "haiku",
    images: false,
  })
  expect(blind.attached.map((a) => a.name)).toEqual(["b.txt"])
  expect(blind.refused).toBe(
    "haiku doesn't take images. Choose another model, or describe it."
  )
})

test("a chip says the kind and size, never less than 1 KB", () => {
  expect(describe({ kind: "image", size: 184 * 1024 })).toBe("Image · 184 KB")
  expect(describe({ kind: "text", size: 12 })).toBe("Text · 1 KB")
})
