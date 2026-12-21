/*
 * How a Prompt names a Skill (port.ts, `prompt`): `/name` at its very
 * start, then a space or nothing, where `name` is one of the Session's.
 */

/**
 * The Skill `text` names, and the rest of it: what follows `/name` and
 * one space, perhaps nothing. Undefined if it names none of `skills`.
 */
export function skillNamed(
  text: string,
  skills: readonly { readonly name: string }[]
): { skill: string; rest: string } | undefined {
  for (const { name } of skills) {
    const named = `/${name}`
    if (text === named) return { skill: name, rest: "" }
    if (text.startsWith(`${named} `))
      return { skill: name, rest: text.slice(named.length + 1) }
  }
  return undefined
}
