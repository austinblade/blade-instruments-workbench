import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { FakeRuntime } from "@workbench/agent-runtime/fake"
import { afterAll, expect, test } from "vitest"

import { startHost } from "./start.ts"

/*
 * The Host's own skills folder, in its State Dir: made when it starts, and
 * listed to a Client, a Skill with a problem too.
 */

const root = mkdtempSync(join(tmpdir(), "workbench-skills-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const stateDir = join(root, "state")
const folder = join(stateDir, "skills")

/** Ask the Host at `apiUrl` for its Skills, as a Client does over the wire. */
function listHostSkills(apiUrl: string) {
  return new Promise<unknown>((done, failed) => {
    const socket = new WebSocket(apiUrl)
    socket.onopen = () =>
      socket.send(
        JSON.stringify({ id: 1, command: { type: "list_host_skills" } })
      )
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data))
      if (message.id !== 1) return
      socket.close()
      if (message.type === "reply") done(message.result)
      else failed(new Error(message.error))
    }
  })
}

function skill(name: string, frontmatter: string) {
  mkdirSync(join(folder, name), { recursive: true })
  writeFileSync(join(folder, name, "SKILL.md"), `---\n${frontmatter}\n---\n`)
}

test("a Client lists the Host's skills folder, and every Skill in it", async () => {
  const host = await startHost({
    stateDir,
    home: root,
    runtime: new FakeRuntime(),
    webDir: join(root, "web"),
    version: "test",
  })
  try {
    expect(existsSync(folder)).toBe(true)
    skill("tdd", "description: Red, then green")
    skill("ship-it", "name: ship-it")

    expect(await listHostSkills(host.apiUrl)).toEqual({
      folder,
      skills: [
        { name: "ship-it", description: "", problem: "no_description" },
        { name: "tdd", description: "Red, then green" },
      ],
    })
  } finally {
    await host.close()
  }
})
