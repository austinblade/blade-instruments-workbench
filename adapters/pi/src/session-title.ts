import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import { lineOf, registerAside, type AsideNames } from "./beside.ts"

/*
 * The private extension that gives a Session its Title for the Workbench,
 * beside the conversation (beside.ts).
 */

export const TITLING: AsideNames = {
  command: "workbench-title-session",
  status: "workbench-session-title",
}

/** Longer than any Title that fits a list: a reply past it isn't one. */
const MAX_CHARS = 80

const INSTRUCTION = `[SESSION TITLE] Stop being the assistant for a moment. Write a title for this conversation, for a list the user will scan weeks from now to find this work again.

Rules:
- 3 to 6 words, one line, in sentence case, in the user's language.
- Name the specific thing worked on and what was done to it: "Quoted newlines in CSV import", "Fix login redirect loop", "Compare queue libraries".
- Use the project's own words for things. Leave out what every title could say: "conversation", "help with", "the project".
- No quotes, no full stop, no emoji, no preamble.
- If the conversation has no subject yet, such as a greeting, reply with nothing.

Reply with the title alone, or with nothing at all.`

/** The model's reply made into a Title, or nothing. */
export const titleOf = (reply: string) =>
  lineOf(reply.replace(/^\s*title:\s*/i, ""), MAX_CHARS)
    ?.replace(/\.+$/, "")
    .trim() || undefined

export default function (pi: ExtensionAPI) {
  registerAside(pi, {
    ...TITLING,
    description: "Title the Session, for the Workbench",
    instruction: INSTRUCTION,
    read: titleOf,
  })
}
