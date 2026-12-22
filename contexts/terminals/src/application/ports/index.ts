export type ShellStart = {
  project: string
  cwd: string
  cols: number
  rows: number
}

export type ShellExit = {
  code: number | null
  signal: string | null
}

export type Unsubscribe = () => void

export interface RunningShell {
  /** Short name of the shell (e.g. `zsh`, `bash`, `sh`). */
  readonly title: string
  write(data: string): void
  resize(cols: number, rows: number): void
  onData(listener: (data: string) => void): Unsubscribe
  readonly exited: Promise<ShellExit>
  stop(): Promise<ShellExit>
}

export interface ShellRunner {
  startShell(start: ShellStart): RunningShell
}

export type TerminalSubscriber = {
  onOutput(data: string): void
  onExited(code: number | null): void
}
