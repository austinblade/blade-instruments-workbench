import { describe, expect, it } from "vitest"

import { buildSandboxedHtml } from "./frame.ts"

describe("buildSandboxedHtml", () => {
  it("injects CSP and theme variables into a full HTML document", () => {
    const out = buildSandboxedHtml(
      "<!doctype html><html><head><title>Hi</title></head><body><h1>Done</h1></body></html>",
      { dark: true, vars: { "--paper": "#161513", "--ink": "#ece9e1" } }
    )
    expect(out).toContain("Content-Security-Policy")
    expect(out).toContain("connect-src 'none'")
    expect(out).toContain("--paper: #161513;")
    expect(out).toContain('classList.add("dark")')
    expect(out).toContain("<h1>Done</h1>")
  })

  it("establishes policy before any fragment or document markup", () => {
    const out = buildSandboxedHtml("<h1>Summary</h1>", {
      dark: false,
      vars: { "--paper": "#f7f6f2" },
    })
    expect(out).toMatch(
      /^<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"/
    )
    expect(out.indexOf("Content-Security-Policy")).toBeLessThan(
      out.indexOf("<h1>")
    )
    expect(out).toContain("<h1>Summary</h1>")
    expect(out).toContain("--paper: #f7f6f2;")
  })
})
