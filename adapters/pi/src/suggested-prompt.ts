import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import { lineOf, registerAside, type AsideNames } from "./beside.ts"

/*
 * The private extension that guesses a person's next Prompt (a Suggested
 * Prompt) for the Workbench, beside the conversation (beside.ts).
 */

export const SUGGESTING: AsideNames = {
  command: "workbench-suggest-prompt",
  status: "workbench-suggested-prompt",
}

/** Longer than any guess worth showing: a reply past it isn't a guess. */
const MAX_CHARS = 120

const INSTRUCTION = `[NEXT MESSAGE] Stop being the assistant for a moment. Predict the user's next message in this conversation — what they would type into the prompt box now, in their own voice.

Aim for the message they would recognise as "I was just about to type that", not the one you think they should send:
- after code was written: "run the tests", "try it", "commit this"
- after a question to them: the answer they are most likely to give, e.g. "yes", "go with the second"
- after a plan: "go ahead", "do it"

Rules:
- 2 to 12 words, one line, in the user's register (their casing, their brevity).
- No question to the assistant you could not predict, no evaluation ("looks good!"), no new idea the conversation has not raised, nothing in the assistant's voice.
- If the last reply ended in an error, or the next step is not clear, or the topic is sensitive, reply with nothing.

Reply with the message alone — no quotes, no preamble — or with nothing at all.`

/** The model's reply made into one line, or nothing. */
export const guessOf = (reply: string) => lineOf(reply, MAX_CHARS)

export default function (pi: ExtensionAPI) {
  registerAside(pi, {
    ...SUGGESTING,
    description: "Guess the person's next Prompt, for the Workbench",
    instruction: INSTRUCTION,
    read: guessOf,
  })
}
