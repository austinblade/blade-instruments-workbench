import type { TerminalStatus, TerminalSummary } from "@workbench/host-api"

import { ScrollbackBuffer } from "../domain/scrollback.ts"
import type {
  RunningShell,
  ShellRunner,
  TerminalSubscriber,
  Unsubscribe,
} from "./ports/index.ts"

const DEFAULT_COLS = 80
const DEFAULT_ROWS = 24

type HeldTerminal = {
  id: string
  project: string
  cwd: string
  defaultTitle: string
  title: string
  status: TerminalStatus
  exitCode: number | null
  shell: RunningShell
  scrollback: ScrollbackBuffer
  subscribers: Set<TerminalSubscriber>
  stopData: Unsubscribe
}

export type Terminals = ReturnType<typeof createTerminals>

/**
 * Interactive Terminals kept by the Host per Project so shells outlive a
 * closed Canvas or window and replay their recent scrollback on reattach.
 */
export function createTerminals({
  runner,
  nextId,
}: {
  runner: ShellRunner
  nextId?: () => string
}) {
  let seq = 0
  const makeId = nextId ?? (() => `term-${++seq}`)
  const held = new Map<string, HeldTerminal>()

  const summaryOf = (t: HeldTerminal): TerminalSummary => ({
    id: t.id,
    project: t.project,
    cwd: t.cwd,
    title: t.title,
    status: t.status,
    exitCode: t.exitCode,
  })

  const requireTerminal = (terminalId: string): HeldTerminal => {
    const t = held.get(terminalId)
    if (!t) throw new Error(`Unknown terminal: ${terminalId}`)
    return t
  }

  return {
    list(project: string): TerminalSummary[] {
      const result: TerminalSummary[] = []
      for (const t of held.values()) {
        if (t.project === project) result.push(summaryOf(t))
      }
      return result
    },

    open({
      project,
      cwd,
      cols = DEFAULT_COLS,
      rows = DEFAULT_ROWS,
    }: {
      project: string
      cwd?: string
      cols?: number
      rows?: number
    }): TerminalSummary {
      const workingDir = cwd ?? project
      const shell = runner.startShell({
        project,
        cwd: workingDir,
        cols,
        rows,
      })
      const id = makeId()
      const scrollback = new ScrollbackBuffer()
      const subscribers = new Set<TerminalSubscriber>()

      const record: HeldTerminal = {
        id,
        project,
        cwd: workingDir,
        defaultTitle: shell.title,
        title: shell.title,
        status: "running",
        exitCode: null,
        shell,
        scrollback,
        subscribers,
        stopData: () => {},
      }

      record.stopData = shell.onData((data) => {
        scrollback.append(data)
        for (const sub of subscribers) sub.onOutput(data)
      })

      void shell.exited.then((exit) => {
        record.status = "exited"
        record.exitCode = exit.code
        for (const sub of subscribers) sub.onExited(exit.code)
      })

      held.set(id, record)
      return summaryOf(record)
    },

    attach(
      terminalId: string,
      subscriber: TerminalSubscriber
    ): { terminal: TerminalSummary; scrollback: string; detach: Unsubscribe } {
      const t = requireTerminal(terminalId)
      t.subscribers.add(subscriber)
      return {
        terminal: summaryOf(t),
        scrollback: t.scrollback.read(),
        detach: () => {
          t.subscribers.delete(subscriber)
        },
      }
    },

    write(terminalId: string, data: string): void {
      const t = requireTerminal(terminalId)
      if (t.status !== "running") return
      t.shell.write(data)
    },

    resize(terminalId: string, cols: number, rows: number): void {
      const t = requireTerminal(terminalId)
      if (t.status !== "running") return
      t.shell.resize(cols, rows)
    },

    rename(terminalId: string, title: string): TerminalSummary {
      const t = requireTerminal(terminalId)
      const trimmed = title.trim()
      t.title = trimmed.length > 0 ? trimmed : t.defaultTitle
      return summaryOf(t)
    },

    reorder(
      project: string,
      terminalIds: readonly string[]
    ): TerminalSummary[] {
      const inProject = new Map<string, HeldTerminal>()
      for (const t of held.values()) {
        if (t.project === project) inProject.set(t.id, t)
      }
      const ordered: HeldTerminal[] = []
      const seen = new Set<string>()
      for (const id of terminalIds) {
        const t = inProject.get(id)
        if (!t || seen.has(id)) continue
        seen.add(id)
        ordered.push(t)
      }
      for (const t of inProject.values()) {
        if (!seen.has(t.id)) ordered.push(t)
      }
      for (const t of ordered) held.delete(t.id)
      for (const t of ordered) held.set(t.id, t)
      return ordered.map(summaryOf)
    },

    async close(terminalId: string): Promise<void> {
      const t = held.get(terminalId)
      if (!t) return
      held.delete(terminalId)
      t.stopData()
      t.subscribers.clear()
      await t.shell.stop()
    },

    async stopAll(): Promise<void> {
      const all = [...held.values()]
      held.clear()
      await Promise.all(
        all.map(async (t) => {
          t.stopData()
          t.subscribers.clear()
          await t.shell.stop()
        })
      )
    },
  }
}
