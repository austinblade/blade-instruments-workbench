import { expect, test } from "vitest"

import { isWebUrl, mayRequest, reachesHost } from "./rules.ts"

const HOST = "http://127.0.0.1:4100"

test("only http(s) addresses open", () => {
  expect(isWebUrl("http://localhost:5173/")).toBe(true)
  for (const url of [
    "file:///etc/hosts",
    "javascript:alert(1)",
    "data:text/html,hi",
    "chrome://gpu",
    "http://",
    undefined,
  ])
    expect(isWebUrl(url)).toBe(false)
})

test("the Host is out of reach by any name of this machine", () => {
  for (const name of [
    "127.0.0.1",
    "localhost",
    "app.localhost",
    "127.1",
    "2130706433",
    "0.0.0.0",
    "[::1]",
    "[::ffff:127.0.0.1]",
  ])
    expect(reachesHost(`http://${name}:4100/`, HOST), name).toBe(true)
  expect(reachesHost("ws://localhost:4100/api/host", HOST)).toBe(true)
  expect(reachesHost("http://localhost:5173/", HOST)).toBe(false)
  expect(reachesHost("https://example.com:4100/", HOST)).toBe(false)
})

test("a Page's own requests can't reach files or the Host", () => {
  expect(mayRequest("https://example.com/a.js", HOST, false)).toBe(true)
  expect(mayRequest("data:image/png;base64,AA", HOST, false)).toBe(true)
  expect(mayRequest("data:text/html,hi", HOST, true)).toBe(false)
  expect(mayRequest("file:///etc/hosts", HOST, false)).toBe(false)
  expect(mayRequest("ws://127.0.0.1:4100/api/host", HOST, false)).toBe(false)
})
