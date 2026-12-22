export { createTerminals, type Terminals } from "./application/terminals.ts"
export type {
  RunningShell,
  ShellExit,
  ShellRunner,
  ShellStart,
  TerminalSubscriber,
  Unsubscribe,
} from "./application/ports/index.ts"
export {
  ScrollbackBuffer,
  DEFAULT_MAX_SCROLLBACK,
} from "./domain/scrollback.ts"
