import type { Skill } from "@workbench/host-api"

/*
 * A Skill, as I name one: / at the very start of a Prompt, then what I
 * have typed of its name, up to the caret. A / anywhere else is just text.
 */

const WRITING = /^\/([\w.-]*)$/

/** The Skill name `text` is writing at `caret`, if it is writing one. */
export function skillAt(text: string, caret: number) {
  return WRITING.exec(text.slice(0, caret))?.[1]
}

/**
 * `text` with the Skill being named at `caret` finished as `name`, a space
 * after it; and the caret, after that space.
 */
export function nameSkill(text: string, caret: number, name: string) {
  const written = `/${name} `
  return { text: written + text.slice(caret), caret: written.length }
}

/**
 * What the / list offers: a Skill, or a Workbench Command, which the Host
 * carries out itself (/compact). A command can be unavailable.
 */
export type Offered =
  | (Skill & { command?: undefined })
  | { name: string; description: string; command: true; unavailable: boolean }

/** /compact, as the / list offers it. */
export const compactCommand = (available: boolean): Offered => ({
  name: "compact",
  description: "Compact the context now. Say after it what to keep.",
  command: true,
  unavailable: !available,
})

/** The Skills named like `query`: names starting with it first, by name. */
export function skillsLike<T extends { name: string }>(
  skills: readonly T[],
  query: string
) {
  const q = query.toLowerCase()
  const starts = skills.filter((s) => s.name.toLowerCase().startsWith(q))
  const within = skills.filter(
    (s) => !starts.includes(s) && s.name.toLowerCase().includes(q)
  )
  return [...starts, ...within]
}
