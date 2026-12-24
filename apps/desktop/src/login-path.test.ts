import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, expect, test } from "vitest"

import { loginShellPath, mergePaths } from "./login-path.ts"

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

/** A stand-in login shell: a script run as `$SHELL -l -i -c <command>`. */
function fakeShell(body: string) {
  const dir = mkdtempSync(join(tmpdir(), "login-path-"))
  dirs.push(dir)
  const shell = join(dir, "shell")
  writeFileSync(shell, `#!/bin/sh\n${body}\n`)
  chmodSync(shell, 0o755)
  return shell
}

test("the shell's PATH is read between the markers, ignoring what rc files print", async () => {
  // Runs the command it is given, as a real shell would, around noise.
  const shell = fakeShell(
    [
      'echo "Welcome back! motd PATH=/nope"',
      'PATH="/Users/me/.local/bin:/opt/homebrew/bin:/usr/bin"',
      'eval "$4"',
      'echo "goodbye"',
    ].join("\n")
  )
  expect(await loginShellPath({ shell, currentPath: "/usr/bin:/bin" })).toBe(
    "/Users/me/.local/bin:/opt/homebrew/bin:/usr/bin:/bin"
  )
})

test("it is run as a login, interactive shell", async () => {
  const shell = fakeShell(
    '[ "$1 $2 $3" = "-l -i -c" ] || exit 1\nPATH=/seen\neval "$4"'
  )
  expect(await loginShellPath({ shell, currentPath: "/usr/bin" })).toBe(
    "/seen:/usr/bin"
  )
})

test("a shell that hangs is killed, and the current PATH kept", async () => {
  const shell = fakeShell("sleep 30")
  const started = Date.now()
  expect(
    await loginShellPath({
      shell,
      currentPath: "/usr/bin:/bin",
      timeoutMs: 200,
    })
  ).toBe("/usr/bin:/bin")
  expect(Date.now() - started).toBeLessThan(2000)
})

test("a shell that fails keeps the current PATH", async () => {
  const shell = fakeShell('PATH=/broken eval "$4"\nexit 3')
  expect(await loginShellPath({ shell, currentPath: "/usr/bin" })).toBe(
    "/usr/bin"
  )
})

test("a shell that prints no markers, or an empty PATH, keeps the current PATH", async () => {
  expect(
    await loginShellPath({ shell: fakeShell("echo hi"), currentPath: "/a" })
  ).toBe("/a")
  expect(
    await loginShellPath({
      shell: fakeShell('PATH="" eval "$4"'),
      currentPath: "/a",
    })
  ).toBe("/a")
})

test("a shell that isn't there keeps the current PATH", async () => {
  expect(
    await loginShellPath({ shell: "/no/such/shell", currentPath: "/a" })
  ).toBe("/a")
})

test("the shell's entries come first, then the current PATH's others, once each", () => {
  expect(mergePaths("/a:/b:/a::/c", "/c:/d:/b:/e")).toBe("/a:/b:/c:/d:/e")
  expect(mergePaths("", "/x")).toBe("/x")
})
