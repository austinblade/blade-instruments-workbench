import { z } from "zod"

/*
 * Terminals over the Host API: interactive shells kept by the Host per
 * Project so they survive a Canvas or window closing.
 */

export const TerminalId = z.string().min(1)
export type TerminalId = z.infer<typeof TerminalId>

export const TerminalStatus = z.enum(["running", "exited"])
export type TerminalStatus = z.infer<typeof TerminalStatus>

export const TerminalSummary = z.object({
  id: TerminalId,
  /** The Project's folder on the Host, as an absolute path. */
  project: z.string(),
  /** The working directory the shell started in. */
  cwd: z.string(),
  /** Short label shown on the shell tab (e.g. `zsh`). */
  title: z.string(),
  status: TerminalStatus,
  exitCode: z.number().nullable(),
})
export type TerminalSummary = z.infer<typeof TerminalSummary>

export const TerminalCommands = [
  z.object({
    type: z.literal("list_terminals"),
    project: z.string().min(1),
  }),
  z.object({
    type: z.literal("open_terminal"),
    project: z.string().min(1),
    cwd: z.string().min(1).optional(),
    cols: z.number().int().min(2).max(1000).optional(),
    rows: z.number().int().min(1).max(500).optional(),
  }),
  z.object({
    type: z.literal("attach_terminal"),
    terminalId: TerminalId,
  }),
  z.object({
    type: z.literal("detach_terminal"),
    terminalId: TerminalId,
  }),
  z.object({
    type: z.literal("write_terminal"),
    terminalId: TerminalId,
    data: z.string(),
  }),
  z.object({
    type: z.literal("resize_terminal"),
    terminalId: TerminalId,
    cols: z.number().int().min(2).max(1000),
    rows: z.number().int().min(1).max(500),
  }),
  z.object({
    type: z.literal("close_terminal"),
    terminalId: TerminalId,
  }),
  z.object({
    type: z.literal("rename_terminal"),
    terminalId: TerminalId,
    title: z.string().max(120),
  }),
  z.object({
    type: z.literal("reorder_terminals"),
    project: z.string().min(1),
    terminalIds: z.array(TerminalId),
  }),
] as const

export const TerminalResults = {
  list_terminals: z.object({ terminals: z.array(TerminalSummary) }),
  open_terminal: z.object({ terminal: TerminalSummary }),
  attach_terminal: z.object({
    terminal: TerminalSummary,
    scrollback: z.string(),
  }),
  detach_terminal: z.object({}),
  write_terminal: z.object({}),
  resize_terminal: z.object({}),
  close_terminal: z.object({}),
  rename_terminal: z.object({ terminal: TerminalSummary }),
  reorder_terminals: z.object({ terminals: z.array(TerminalSummary) }),
} as const

export const TerminalMessages = [
  z.object({
    type: z.literal("terminal_output"),
    terminalId: TerminalId,
    data: z.string(),
  }),
  z.object({
    type: z.literal("terminal_exited"),
    terminalId: TerminalId,
    code: z.number().nullable(),
  }),
] as const
