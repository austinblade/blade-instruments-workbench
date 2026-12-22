import type { Command, HostMessage } from "@workbench/host-api"
import type { Terminals } from "@workbench/terminals"

export const TERMINAL_COMMANDS = new Set<Command["type"]>([
  "list_terminals",
  "open_terminal",
  "attach_terminal",
  "detach_terminal",
  "write_terminal",
  "resize_terminal",
  "close_terminal",
  "rename_terminal",
  "reorder_terminals",
])

export type TerminalContext = {
  terminals: Terminals
  resolveProject(path: string): Promise<string>
  send(message: HostMessage): void
  attachedTerminals: Map<string, () => void>
}

export async function runTerminals(
  command: Command,
  context: TerminalContext
): Promise<unknown> {
  const { terminals, resolveProject, send, attachedTerminals } = context
  switch (command.type) {
    case "list_terminals": {
      const project = await resolveProject(command.project)
      return { terminals: terminals.list(project) }
    }
    case "open_terminal": {
      const project = await resolveProject(command.project)
      const cwd = command.cwd ? await resolveProject(command.cwd) : project
      const terminal = terminals.open({
        project,
        cwd,
        cols: command.cols,
        rows: command.rows,
      })
      return { terminal }
    }
    case "attach_terminal": {
      attachedTerminals.get(command.terminalId)?.()
      const { terminal, scrollback, detach } = terminals.attach(
        command.terminalId,
        {
          onOutput: (data) =>
            send({
              type: "terminal_output",
              terminalId: command.terminalId,
              data,
            }),
          onExited: (code) =>
            send({
              type: "terminal_exited",
              terminalId: command.terminalId,
              code,
            }),
        }
      )
      attachedTerminals.set(command.terminalId, detach)
      return { terminal, scrollback }
    }
    case "detach_terminal": {
      attachedTerminals.get(command.terminalId)?.()
      attachedTerminals.delete(command.terminalId)
      return {}
    }
    case "write_terminal":
      terminals.write(command.terminalId, command.data)
      return {}
    case "resize_terminal":
      terminals.resize(command.terminalId, command.cols, command.rows)
      return {}
    case "close_terminal":
      attachedTerminals.get(command.terminalId)?.()
      attachedTerminals.delete(command.terminalId)
      await terminals.close(command.terminalId)
      return {}
    case "rename_terminal":
      return {
        terminal: terminals.rename(command.terminalId, command.title),
      }
    case "reorder_terminals": {
      const project = await resolveProject(command.project)
      return {
        terminals: terminals.reorder(project, command.terminalIds),
      }
    }
  }
}
