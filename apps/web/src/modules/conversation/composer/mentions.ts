/*
 * A mention of a Project File, as I write one: @ at the start of a word,
 * then what I have typed of its path, up to the caret. An @ in the middle
 * of a word, as in an email address, is just text.
 */

/** The mention being written before `caret`: where its @ is, and its query. */
export type Mention = { at: number; query: string }

const WRITING = /(?:^|\s)@([^\s@]*)$/

/** The mention `text` is writing at `caret`, if it is writing one. */
export function mentionAt(text: string, caret: number): Mention | undefined {
  const written = WRITING.exec(text.slice(0, caret))
  if (!written) return undefined
  const query = written[1]!
  return { at: caret - query.length - 1, query }
}

/**
 * `text` with the mention being written at `caret` finished as `path`, a
 * space after it; and the caret, after that space.
 */
export function mention(text: string, caret: number, path: string) {
  const { at } = mentionAt(text, caret) ?? { at: caret }
  const written = `@${path} `
  return {
    text: text.slice(0, at) + written + text.slice(caret),
    caret: at + written.length,
  }
}
