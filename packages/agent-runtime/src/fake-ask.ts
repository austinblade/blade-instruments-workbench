import type { Ask, Run } from "./fake-script.ts"
import type { AgentEvent } from "./port.ts"

/**
 * The Agent asks `ask` as Question `id`, and waits for an answer or its
 * time limit: undefined is no answer.
 */
export function askAndWait(
  run: Run,
  id: string,
  ask: Ask,
  emit: (event: AgentEvent) => void
) {
  return new Promise<string | undefined>((answered) => {
    const timer =
      ask.timeLimit && setTimeout(() => answered(undefined), ask.timeLimit)
    run.asking = {
      id,
      answer: (answer) => {
        if (timer) clearTimeout(timer)
        answered(answer)
      },
    }
    emit({ type: "question_asked", question: { ...ask, id } })
  })
}
