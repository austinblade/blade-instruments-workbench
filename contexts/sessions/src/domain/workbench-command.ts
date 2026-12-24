import { WORKBENCH_COMMANDS } from "@workbench/host-api"

/** A Workbench Command a person sent: its name, and what they said after. */
export type WorkbenchCommand = {
  readonly name: string
  readonly instructions?: string
}

const COMMAND = /^\/([\w-]+)(?:\s+([\s\S]*))?$/

/** The Workbench Command `text` is, if it is one: `/compact keep X`. */
export function workbenchCommand(text: string): WorkbenchCommand | undefined {
  const match = COMMAND.exec(text.trim())
  const name = match?.[1]
  if (!name || !WORKBENCH_COMMANDS.includes(name)) return undefined
  const instructions = match[2]?.trim()
  return { name, ...(instructions && { instructions }) }
}
