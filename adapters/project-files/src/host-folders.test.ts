import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import type {
  ProcessRunner,
  ProcessStart,
  RunningProcess,
} from "@workbench/sandbox"
import { afterEach, describe, expect, it } from "vitest"

import { hostFolders } from "./host-folders.ts"

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

async function makeTemp() {
  const dir = await mkdtemp(join(tmpdir(), "wb-folders-"))
  dirs.push(dir)
  return dir
}

async function fakeBin() {
  const bin = await makeTemp()
  const git = join(bin, "git")
  await writeFile(git, "")
  await chmod(git, 0o755)
  return bin
}

function scripted(
  reply: (start: ProcessStart) => { stdout: string; code: number }
): ProcessRunner {
  return {
    start(start) {
      const { stdout, code } = reply(start)
      const exited = Promise.resolve({ code, signal: null })
      const child: RunningProcess = {
        pid: 1,
        write: () => {},
        onStdout: (listener) => (listener(Buffer.from(stdout)), () => {}),
        onStderr: () => () => {},
        exited,
        stop: () => exited,
      }
      return child
    },
  }
}

describe("hostFolders", () => {
  it("lists visible folders in home by default, sorted, skipping files and dotfiles", async () => {
    const home = await makeTemp()
    await mkdir(join(home, "Documents"))
    await mkdir(join(home, "dev"))
    await mkdir(join(home, ".ssh"))
    await writeFile(join(home, "notes.txt"), "hi")
    const linkedTarget = await makeTemp()
    await symlink(linkedTarget, join(home, "alpha-link"))

    const folders = hostFolders({
      home,
      runner: scripted(() => ({ stdout: "", code: 1 })),
    })
    const listed = await folders.list()

    expect(listed).toEqual({
      path: home,
      parent: dirname(home),
      home,
      folders: ["alpha-link", "dev", "Documents"],
    })
  })

  it("navigates into subfolders and reaches root with parent null", async () => {
    const home = await makeTemp()
    await mkdir(join(home, "dev", "tally"), { recursive: true })
    const folders = hostFolders({
      home,
      runner: scripted(() => ({ stdout: "", code: 1 })),
    })

    const inside = await folders.list("~/dev")
    expect(inside.path).toBe(join(home, "dev"))
    expect(inside.parent).toBe(home)
    expect(inside.folders).toEqual(["tally"])

    const root = await folders.list("/")
    expect(root.path).toBe("/")
    expect(root.parent).toBeNull()
  })

  it("explains why an unreadable or missing folder can't be opened", async () => {
    const home = await makeTemp()
    const secret = join(home, "Private")
    await mkdir(secret)
    await chmod(secret, 0o000)
    const folders = hostFolders({
      home,
      runner: scripted(() => ({ stdout: "", code: 1 })),
    })

    try {
      await expect(folders.list(secret)).rejects.toThrow(
        "Can't open ~/Private: permission denied"
      )
    } finally {
      await chmod(secret, 0o755)
    }

    await expect(folders.list(join(home, "missing"))).rejects.toThrow(
      "Can't open ~/missing: no such folder"
    )
  })

  it("reports a git repository's current branch and null for a plain folder", async () => {
    const home = await makeTemp()
    const bin = await fakeBin()
    const repo = join(home, "tally")
    const plain = join(home, "scratch")

    const folders = hostFolders({
      home,
      environment: { PATH: bin, HOME: home },
      runner: scripted((start) =>
        start.cwd === repo
          ? { stdout: "feature/export\n", code: 0 }
          : { stdout: "", code: 128 }
      ),
    })

    expect(await folders.branch(repo)).toBe("feature/export")
    expect(await folders.branch(plain)).toBeNull()
  })
})
