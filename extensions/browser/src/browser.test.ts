import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, expect, test } from "vitest"

import { isLoopback, siteName, toAddress } from "./address.ts"
import { allowedSites } from "./allowed.ts"
import { pageText } from "./describe.ts"
import { pickedName } from "./picked.ts"
import { act, navigation, waiting } from "./tools.ts"

const root = mkdtempSync(path.join(tmpdir(), "browser-"))
afterEach(() => rmSync(root, { recursive: true, force: true }))

test("an address as typed: http for this machine, https for the web", () => {
  expect(toAddress("localhost:5173/new")).toBe("http://localhost:5173/new")
  expect(toAddress("example.com")).toBe("https://example.com/")
  for (const typed of ["", "two words", "file:///etc/hosts", "javascript:x"])
    expect(toAddress(typed)).toBeUndefined()
})

test("only this machine's own names go without asking", () => {
  for (const site of [
    "http://localhost:5173",
    "http://app.localhost",
    "http://127.0.0.1:80",
    "http://[::1]:3000",
  ])
    expect(isLoopback(site), site).toBe(true)
  for (const site of [
    "https://localhost.example.com",
    "https://127.0.0.1.example.com",
    "https://example.com",
    "",
  ])
    expect(isLoopback(site), site).toBe(false)
})

test("a Question names a site by its host, and says when it isn't https", () => {
  expect(siteName("https://example.com")).toBe("example.com")
  expect(siteName("http://example.com")).toBe("http://example.com")
})

test("what the Agent asks is checked before anything is done", () => {
  expect(navigation({ to: "back" })).toEqual({ kind: "go", to: "back" })
  expect(() => navigation({ to: "file:///etc/hosts" })).toThrow("http(s)")
  expect(() => act({ action: "click" })).toThrow("number")
  expect(() => act({ action: "type", control: 1 })).toThrow('"text"')
  expect(() => act({ action: "drag", control: 1 })).toThrow("action is")
  expect(waiting({ seconds: 9999 }).seconds).toBe(60)
})

test("a site is allowed for its Session only, and forgotten with it", () => {
  const site = "https://example.com"
  const allowed = allowedSites()
  allowed.allow(root, "one", site)
  // Another Host, after a restart, still knows.
  expect(allowedSites().has(root, "one", site)).toBe(true)
  expect(allowed.has(root, "two", site)).toBe(false)
  allowed.forget("one")
  expect(allowed.has(root, "one", site)).toBe(false)
})

test("the Agent is told when a control is another site's", () => {
  const button = { role: "button", states: [] }
  const text = pageText({
    url: "http://localhost:3000/pay",
    title: "Pay",
    text: "Total",
    truncated: false,
    console: [],
    controls: [
      { ...button, number: 1, name: "Back", site: "http://localhost:3000" },
      { ...button, number: 2, name: "Pay", site: "https://pay.example" },
    ],
    moreControls: 0,
    notes: [],
  })
  expect(text).toContain('[1] button "Back"\n')
  expect(text).toContain('[2] button "Pay" on https://pay.example')
})

test("a picked element's file is named for its tag and classes", () => {
  const html = '<button id="add" class="primary md:flex">Add</button>'
  expect(pickedName({ html })).toBe("button.primary.html")
  expect(pickedName({ html: "<my-card>" })).toBe("my-card.html")
})
