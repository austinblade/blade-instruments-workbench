import type { AgentToolResult } from "@workbench/extension-api"

/** Do `work`, with the time it takes not counted: the person's own. */
type Paused = <T>(work: () => Promise<T>) => Promise<T>

/**
 * Run a Tool Call for `ms` milliseconds at most, not counting what it does
 * `paused`. Out of time, its signal aborts and the Agent is told. It aborts
 * too with `signal`, once its Run is over.
 */
export async function withinLimit(
  ms: number,
  signal: AbortSignal,
  call: (signal: AbortSignal, paused: Paused) => Promise<AgentToolResult>
): Promise<AgentToolResult> {
  const outOfTime = new AbortController()
  let left = ms
  let started = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let waiting = 0
  const run = () => {
    started = Date.now()
    timer = setTimeout(() => outOfTime.abort(), left)
  }
  const paused: Paused = async (work) => {
    if (waiting++ === 0) {
      clearTimeout(timer)
      left -= Date.now() - started
    }
    try {
      return await work()
    } finally {
      if (--waiting === 0) run()
    }
  }
  const late = new Promise<AgentToolResult>((tell) =>
    outOfTime.signal.addEventListener("abort", () =>
      tell({
        text: `That took longer than ${Math.round(ms / 1000)} seconds, so it was given up.`,
        isError: true,
      })
    )
  )
  run()
  try {
    return await Promise.race([
      call(AbortSignal.any([signal, outOfTime.signal]), paused),
      late,
    ])
  } finally {
    // Settled: a pause that ends later starts no clock.
    waiting = Number.POSITIVE_INFINITY
    clearTimeout(timer)
  }
}
