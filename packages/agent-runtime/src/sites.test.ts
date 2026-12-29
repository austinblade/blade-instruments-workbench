import { expect, test } from "vitest"

import { localModelSite } from "./sites.ts"

test("a local model on this machine is reached on its port", () => {
  expect(localModelSite("http://127.0.0.1:11434/v1")).toEqual({
    host: "localhost",
    port: 11434,
    for: "Local model",
  })
  expect(localModelSite("http://localhost:1234/v1")).toEqual({
    host: "localhost",
    port: 1234,
    for: "Local model",
  })
  expect(localModelSite("http://[::1]:8080")).toEqual({
    host: "localhost",
    port: 8080,
    for: "Local model",
  })
})

test("a local model's port is its scheme's when it names none", () => {
  expect(localModelSite("http://localhost/v1")?.port).toBe(80)
  expect(localModelSite("https://localhost/v1")?.port).toBe(443)
})

test("a model server elsewhere is reached by its host and port", () => {
  expect(localModelSite("http://studio.local:11434/v1")).toEqual({
    host: "studio.local",
    port: 11434,
    for: "Local model",
  })
})

test("an address that isn't a URL is no Site", () => {
  expect(localModelSite("not a url")).toBeUndefined()
})
