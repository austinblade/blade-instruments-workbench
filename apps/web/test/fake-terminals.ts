import type { Command, HostMessage, TerminalSummary } from "@workbench/host-api"

type Send = (message: HostMessage) => void

type FakeTerm = {
  summary: TerminalSummary
  scrollback: string
  written: string[]
  subscribers: Set<Send>
}

export class FakeTerminals {
  private seq = 0
  private readonly home: string
  private readonly items = new Map<string, FakeTerm>()
  /** The code the next shell exits with by the time its screen attaches. */
  private exitsBeforeAttach: number | undefined

  constructor(home: string) {
    this.home = home
  }

  private resolve(path: string): string {
    return path === "~"
      ? this.home
      : path.startsWith("~/")
        ? `${this.home}${path.slice(1)}`
        : path
  }

  all(): TerminalSummary[] {
    return [...this.items.values()].map((t) => ({ ...t.summary }))
  }

  byIndex(index: number): TerminalSummary | undefined {
    return this.all()[index]
  }

  print(terminalId: string, data: string): void {
    const item = this.items.get(terminalId)
    if (!item) throw new Error(`Unknown fake terminal: ${terminalId}`)
    item.scrollback += data
    for (const send of item.subscribers) {
      send({ type: "terminal_output", terminalId, data })
    }
  }

  exit(terminalId: string, code: number | null): void {
    const item = this.items.get(terminalId)
    if (!item) throw new Error(`Unknown fake terminal: ${terminalId}`)
    item.summary.status = "exited"
    item.summary.exitCode = code
    for (const send of item.subscribers) {
      send({ type: "terminal_exited", terminalId, code })
    }
  }

  /**
   * The next shell exits with `code` before its screen attaches: it was
   * running when opened, and the exit had no one to tell.
   */
  exitBeforeAttach(code: number): void {
    this.exitsBeforeAttach = code
  }

  detachSend(send: Send): void {
    for (const item of this.items.values()) {
      item.subscribers.delete(send)
    }
  }

  private reorder(project: string, ids: readonly string[]): TerminalSummary[] {
    const inProject = new Map<string, FakeTerm>()
    for (const [id, item] of this.items) {
      if (item.summary.project === project) inProject.set(id, item)
    }
    const ordered: FakeTerm[] = []
    const seen = new Set<string>()
    for (const id of ids) {
      const item = inProject.get(id)
      if (!item || seen.has(id)) continue
      seen.add(id)
      ordered.push(item)
    }
    for (const item of inProject.values()) {
      if (!seen.has(item.summary.id)) ordered.push(item)
    }
    for (const item of ordered) this.items.delete(item.summary.id)
    for (const item of ordered) this.items.set(item.summary.id, item)
    return ordered.map((t) => ({ ...t.summary }))
  }

  private rename(terminalId: string, title: string): TerminalSummary {
    const item = this.items.get(terminalId)
    if (!item) throw new Error(`Unknown terminal: ${terminalId}`)
    const trimmed = title.trim()
    item.summary.title = trimmed.length > 0 ? trimmed : "zsh"
    return { ...item.summary }
  }

  run(command: Command, send: Send): unknown {
    switch (command.type) {
      case "list_terminals": {
        const project = this.resolve(command.project)
        const terminals = [...this.items.values()]
          .filter((t) => t.summary.project === project)
          .map((t) => ({ ...t.summary }))
        return { terminals }
      }
      case "open_terminal": {
        const project = this.resolve(command.project)
        const cwd = command.cwd ? this.resolve(command.cwd) : project
        const id = `term-${++this.seq}`
        const summary: TerminalSummary = {
          id,
          project,
          cwd,
          title: "zsh",
          status: "running",
          exitCode: null,
        }
        this.items.set(id, {
          summary,
          scrollback: "",
          written: [],
          subscribers: new Set(),
        })
        return { terminal: { ...summary } }
      }
      case "attach_terminal": {
        const item = this.items.get(command.terminalId)
        if (!item) throw new Error(`Unknown terminal: ${command.terminalId}`)
        if (this.exitsBeforeAttach !== undefined) {
          this.exit(command.terminalId, this.exitsBeforeAttach)
          this.exitsBeforeAttach = undefined
        }
        item.subscribers.add(send)
        return { terminal: { ...item.summary }, scrollback: item.scrollback }
      }
      case "detach_terminal": {
        this.items.get(command.terminalId)?.subscribers.delete(send)
        return {}
      }
      case "write_terminal": {
        this.items.get(command.terminalId)?.written.push(command.data)
        return {}
      }
      case "resize_terminal":
        return {}
      case "close_terminal": {
        this.items.delete(command.terminalId)
        return {}
      }
      case "rename_terminal":
        return { terminal: this.rename(command.terminalId, command.title) }
      case "reorder_terminals":
        return {
          terminals: this.reorder(
            this.resolve(command.project),
            command.terminalIds
          ),
        }
      default:
        return undefined
    }
  }
}
