import type { Run, Tool } from "./fake-script.ts"
import type { AgentEvent } from "./port.ts"

/**
 * The Fake Runtime's Agent uses a tool as `part` scripts it: it starts,
 * prints its output a line at a time, holds if it is told to, printing
 * whatever `run.print` gives it, and ends, unless its Run is stopped first.
 * One its Agent isn't `allowed` ends at once as an error, changing nothing.
 */
export async function useTool(
  run: Run,
  toolCallId: string,
  part: Tool,
  emit: (event: AgentEvent) => void,
  delay: number,
  allowed = true
) {
  const { tool: name, kind, target, prints = [] } = part
  emit({ type: "tool_call_started", toolCallId, name, kind, target })
  if (!allowed) return refuse(toolCallId, part, emit)
  const printed: string[] = []
  const print = (line: string) => {
    printed.push(line)
    emit({ type: "tool_call_output", toolCallId, output: printed.join("\n") })
  }
  for (const line of prints) {
    await sleep(delay)
    if (run.stopped) return
    print(line)
  }
  for (let line = await held(run, part); line !== undefined;) {
    print(line)
    line = await held(run, part)
  }
  await sleep(delay * 4)
  if (run.stopped) return
  const { failed = false, exitCode, change, took } = part
  emit({
    type: "tool_call_ended",
    toolCallId,
    output: part.output ?? (prints.length ? printed.join("\n") : undefined),
    failed,
    exitCode,
    change,
    took,
  })
}

/** End a Tool Call the Agent may not make, as an error and with no change. */
function refuse(
  toolCallId: string,
  part: Tool,
  emit: (event: AgentEvent) => void
) {
  emit({
    type: "tool_call_ended",
    toolCallId,
    output: `${part.tool} is not allowed for this Agent`,
    failed: true,
  })
}

/** The next line a held tool prints; undefined once it is let go. */
function held(run: Run, part: Tool) {
  if (!part.holds || run.stopped) return undefined
  return new Promise<string | undefined>((go) => {
    run.release = () => {
      run.print = undefined
      go(undefined)
    }
    run.print = (line) => {
      run.release = run.print = undefined
      go(line)
    }
  })
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
