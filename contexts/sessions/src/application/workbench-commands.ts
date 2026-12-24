import { workbenchCommand } from "../domain/index.ts"

/** A person's Prompt: to a Session, its text, then what else it takes. */
export type Prompt<Rest extends unknown[]> = (
  id: string,
  text: string,
  ...rest: Rest
) => Promise<void>

/**
 * A person's Prompt, unless it is a Workbench Command, which the Host
 * carries out instead: the Agent never reads it, and the Session doesn't
 * keep it as a Prompt. /compact compacts now, its summary keeping what
 * follows it.
 */
export function commanding<Rest extends unknown[]>(
  prompt: Prompt<Rest>,
  compact: (id: string, instructions?: string) => Promise<void>
) {
  return (id: string, text: string, ...rest: Rest) => {
    const command = workbenchCommand(text)
    if (!command) return prompt(id, text, ...rest)
    return compact(id, command.instructions)
  }
}
