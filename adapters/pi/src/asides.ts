import type { AsideNames } from "./beside.ts"
import type { PiRecord, RpcConnection } from "./rpc.ts"
import { SUGGESTING } from "./suggested-prompt.ts"
import { TITLING } from "./session-title.ts"

/*
 * The adapter's side of a Suggested Prompt and a Title: pi's RPC has no
 * operation for a model call beside the conversation, so the adapter runs
 * the private command an extension registers in the child (beside.ts), and
 * hears the reply as the status it says before the command is done.
 */

export type Asides = {
  connection: RpcConnection
  /** A Prompt is on its way to pi. */
  prompting?: unknown
  translation: { readonly working: boolean }
  /** The extensions' commands its child has: once asked. */
  commands?: Promise<Set<string>>
  /** What its child last said under each status, until it is taken. */
  said?: Map<string, string | undefined>
}

/** The adapter's own commands here, which no Prompt may run. */
export const ASIDE_COMMANDS = [SUGGESTING.command, TITLING.command]
const STATUSES = new Set([SUGGESTING.status, TITLING.status])

/**
 * What the child's model says to `aside`, or null. Not while a Run goes or
 * a Prompt is on its way. Never a Prompt of the Session's, nor counted as
 * one: a Prompt sent meanwhile starts its Run, and that aborts it.
 */
export async function askBeside(session: Asides, aside: AsideNames) {
  if (session.translation.working || session.prompting) return null
  session.commands ??= extensionCommands(session.connection)
  // Without the extension, pi would send the command to the model.
  if (!(await session.commands).has(aside.command)) return null
  const said = (session.said ??= new Map())
  said.delete(aside.status)
  const response = await session.connection.send({
    type: "prompt",
    message: `/${aside.command}`,
  })
  const reply = said.get(aside.status)
  said.delete(aside.status)
  if (response.command !== "prompt") return null
  if (response.data.disposition !== "handled") return null
  return reply ?? null
}

/** Whether `record` is the child replying to an aside: if so, it is kept. */
export function heardAside(session: Asides, record: PiRecord) {
  if (
    record.type !== "extension_ui_request" ||
    record.method !== "setStatus" ||
    !STATUSES.has(record.statusKey)
  )
    return false
  const said = (session.said ??= new Map())
  said.set(record.statusKey, record.statusText)
  return true
}

/** What pi has as extensions' commands, not as Prompts. */
async function extensionCommands(connection: RpcConnection) {
  const commands = await connection.send({ type: "get_commands" })
  return new Set(
    commands.command === "get_commands"
      ? commands.data.commands
          .filter((command) => command.source === "extension")
          .map((command) => command.name)
      : []
  )
}
