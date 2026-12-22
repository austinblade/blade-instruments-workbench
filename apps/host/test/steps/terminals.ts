import type { HostClient } from "@workbench/host-client"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

type TermState = {
  client?: HostClient
  terminalId?: string
  terminalIds: string[]
  output: string
  reattachedScrollback: string
  reattachedStatus?: string
}

let state: TermState = { terminalIds: [], output: "", reattachedScrollback: "" }

async function waitForOutput(
  read: () => string,
  expected: string,
  timeoutMs = 5_000
) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (read().includes(expected)) return
    await new Promise((r) => setTimeout(r, 25))
  }
  expect(read()).toContain(expected)
}

async function openAndAttach(project: string) {
  const client = await world().connect()
  const opened = await client.openTerminal(project)
  state = {
    client,
    terminalId: opened.id,
    terminalIds: [opened.id],
    output: "",
    reattachedScrollback: "",
  }
  client.onTerminalOutput((id, data) => {
    if (id === opened.id) state.output += data
  })
  const attached = await client.attachTerminal(opened.id)
  state.output += attached.scrollback
  return { client, terminal: opened }
}

export const terminalSteps: Steps = (step) => {
  step("a Project at {string}", (project: string) => {
    world().project(project)
    state = { terminalIds: [], output: "", reattachedScrollback: "" }
  })

  step("a Client opens a Terminal in {string}", async (project: string) => {
    await openAndAttach(project)
  })

  step("the Client writes {string} to the Terminal", async (raw: string) => {
    const data = raw.replace(/\\n/g, "\r")
    await state.client!.writeTerminal(state.terminalId!, data)
  })

  step("the Terminal outputs {string}", async (expected: string) => {
    await waitForOutput(() => state.output, expected)
  })

  step(
    "a running Terminal in {string} that printed {string}",
    async (project: string, marker: string) => {
      world().project(project)
      const { client, terminal } = await openAndAttach(project)
      await client.writeTerminal(terminal.id, `echo ${marker}\r`)
      await waitForOutput(() => state.output, marker)
    }
  )

  step(
    "the Client detaches and another Client attaches to the Terminal",
    async () => {
      await state.client!.detachTerminal(state.terminalId!)
      const second = await world().connect()
      const attached = await second.attachTerminal(state.terminalId!)
      state.reattachedScrollback = attached.scrollback
      state.reattachedStatus = attached.terminal.status
      state.client = second
    }
  )

  step("the new Client receives {string}", (expected: string) => {
    expect(state.reattachedScrollback).toContain(expected)
  })

  step("the Terminal is still running", async () => {
    if (state.reattachedStatus) {
      expect(state.reattachedStatus).toBe("running")
      return
    }
    const attached = await state.client!.attachTerminal(state.terminalId!)
    expect(attached.terminal.status).toBe("running")
  })

  step("a running Terminal in {string}", async (project: string) => {
    world().project(project)
    await openAndAttach(project)
  })

  step("the Client closes the Terminal", async () => {
    await state.client!.closeTerminal(state.terminalId!)
  })

  step(
    "the Terminal is no longer listed for {string}",
    async (project: string) => {
      const list = await state.client!.listTerminals(project)
      expect(list.some((t) => t.id === state.terminalId)).toBe(false)
    }
  )

  step("a Client opens two Terminals in {string}", async (project: string) => {
    const client = await world().connect()
    const first = await client.openTerminal(project)
    const second = await client.openTerminal(project)
    state = {
      client,
      terminalId: first.id,
      terminalIds: [first.id, second.id],
      output: "",
      reattachedScrollback: "",
    }
  })

  step(
    "{string} lists {int} Terminals",
    async (project: string, count: number) => {
      const list = await state.client!.listTerminals(project)
      expect(list).toHaveLength(count)
    }
  )

  step(
    "the Client resizes the Terminal to {int} columns by {int} rows",
    async (cols: number, rows: number) => {
      await state.client!.resizeTerminal(state.terminalId!, cols, rows)
    }
  )

  step("the Client renames the Terminal to {string}", async (title: string) => {
    await state.client!.renameTerminal(state.terminalId!, title)
  })

  step(
    "{string} lists a Terminal named {string}",
    async (project: string, title: string) => {
      const list = await state.client!.listTerminals(project)
      expect(list.some((t) => t.title === title)).toBe(true)
    }
  )

  step(
    "the Client renames the first Terminal to {string}",
    async (title: string) => {
      await state.client!.renameTerminal(state.terminalIds[0]!, title)
    }
  )

  step(
    "the Client renames the second Terminal to {string}",
    async (title: string) => {
      await state.client!.renameTerminal(state.terminalIds[1]!, title)
    }
  )

  step(
    "the Client reorders {string}'s Terminals so {string} comes first",
    async (project: string, firstTitle: string) => {
      const list = await state.client!.listTerminals(project)
      const first = list.find((t) => t.title === firstTitle)
      expect(first).toBeDefined()
      const nextOrder = [
        first!.id,
        ...list.filter((t) => t.id !== first!.id).map((t) => t.id),
      ]
      await state.client!.reorderTerminals(project, nextOrder)
    }
  )

  step(
    "{string} lists the Terminals in order {string}, {string}",
    async (project: string, first: string, second: string) => {
      const list = await state.client!.listTerminals(project)
      expect(list.map((t) => t.title)).toEqual([first, second])
    }
  )
}
