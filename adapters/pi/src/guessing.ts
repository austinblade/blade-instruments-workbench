import type { PiRecord, RpcConnection } from "./rpc.ts"
import { SUGGEST_COMMAND, SUGGESTED_STATUS } from "./suggested-prompt.ts"

/*
 * The adapter's side of a Suggested Prompt: pi's RPC has no operation for
 * a model call beside the conversation, so the adapter runs the private
 * command suggested-prompt.ts registers in the child, and hears the guess
 * as the status it says before the command is done.
 */

export type Guessing = {
  connection: RpcConnection
  /** Whether its child has the suggested-prompt extension: once asked. */
  canGuess?: Promise<boolean>
  /** The guess its child last said, until `guessIn` takes it. */
  guessed?: string
}

/**
 * The child's guess at the person's next Prompt, or null. Never a Prompt
 * of the Session's, nor counted as one: a Prompt sent meanwhile starts its
 * Run, and that aborts the guess.
 */
export async function guessIn(session: Guessing) {
  session.canGuess ??= hasCommand(session.connection, SUGGEST_COMMAND)
  // Without the extension, pi would send the command to the model.
  if (!(await session.canGuess)) return null
  session.guessed = undefined
  const response = await session.connection.send({
    type: "prompt",
    message: `/${SUGGEST_COMMAND}`,
  })
  const guessed = session.guessed
  session.guessed = undefined
  if (response.command !== "prompt") return null
  if (response.data.disposition !== "handled") return null
  return guessed ?? null
}

/** Whether `record` is the child saying its guess: if so, it is kept. */
export function heardGuess(session: Guessing, record: PiRecord) {
  if (
    record.type !== "extension_ui_request" ||
    record.method !== "setStatus" ||
    record.statusKey !== SUGGESTED_STATUS
  )
    return false
  session.guessed = record.statusText
  return true
}

/** Whether pi has `name` as an extension's command, not as a Prompt. */
async function hasCommand(connection: RpcConnection, name: string) {
  const commands = await connection.send({ type: "get_commands" })
  return (
    commands.command === "get_commands" &&
    commands.data.commands.some(
      (command) => command.name === name && command.source === "extension"
    )
  )
}
