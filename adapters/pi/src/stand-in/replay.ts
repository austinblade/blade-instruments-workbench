import {
  fixture,
  indexOf,
  piBetween,
  swap,
  type Line,
  type Rec,
} from "./fixtures.ts"
import type { Script } from "./script.ts"

const isCommand = (type: string) => (l: Line) =>
  l.from === "adapter" && l.record.type === type
const isSettled = (l: Line) => l.record.type === "agent_settled"
const isResponseTo = (id: unknown) => (l: Line) =>
  l.from === "pi" && l.record.type === "response" && l.record.id === id

/** pi's records for a Prompt answered at once, with this reply's text. */
function replying(command: Rec, reply: string): Rec[] {
  const lines = fixture("reply")
  const prompt = indexOf(lines, isCommand("prompt"))
  const records = piBetween(lines, prompt, indexOf(lines, isSettled, prompt))
  const said = String(lines[prompt]!.record.message)
  const answered = records.find(
    (r) => r.type === "message_end" && (r.message as Rec).role === "assistant"
  )
  const captured = (
    (answered!.message as Rec).content as { text: string }[]
  )[0]!.text
  const swaps = new Map([
    [said, String(command.message)],
    [captured, reply],
  ])
  let streamed = false
  return records.flatMap((record) => {
    if (record.type === "response") return [{ ...record, id: command.id }]
    const update = record.assistantMessageEvent as Rec | undefined
    if (update?.type !== "text_delta") return [swap(record, swaps)]
    if (streamed) return []
    streamed = true
    return (reply.match(/\S+\s*/g) ?? [reply]).map((delta) => ({
      ...record,
      assistantMessageEvent: { ...update, delta },
    }))
  })
}

/** pi's records for a Prompt whose model keeps working: until, and after, abort. */
function working(command: Rec) {
  const lines = fixture("stop")
  const prompt = indexOf(lines, isCommand("prompt"))
  const abort = indexOf(lines, isCommand("abort"), prompt)
  // The adapter takes back what was steered before it aborts.
  const stopping = indexOf(
    lines,
    (l) => isCommand("clear_queue")(l) || isCommand("abort")(l),
    prompt
  )
  const swaps = new Map([
    [String(lines[prompt]!.record.message), String(command.message)],
  ])
  const head = piBetween(lines, prompt, stopping - 1).map((r) =>
    r.type === "response" ? { ...r, id: command.id } : swap(r, swaps)
  )
  const end = indexOf(lines, isResponseTo(lines[abort]!.record.id), abort)
  return { head, tail: piBetween(lines, abort, end) }
}

/** A Prompt sent mid-Run with a streaming behaviour: pi queues it. */
function queued(command: Rec) {
  const lines = fixture("steer")
  const steer = indexOf(
    lines,
    (l) => isCommand("prompt")(l) && "streamingBehavior" in l.record
  )
  const swaps = new Map([
    [String(lines[steer]!.record.message), String(command.message)],
  ])
  const end = indexOf(lines, isResponseTo(lines[steer]!.record.id), steer)
  return piBetween(lines, steer, end).map((r) =>
    r.type === "response" ? { ...r, id: command.id } : swap(r, swaps)
  )
}

/**
 * pi's records for `clear_queue`: from the capture that took steers back if
 * there are any, else from the Stop that found none.
 */
function clearing(command: Rec, steering: string[]) {
  const lines = fixture(steering.length ? "unsteer" : "stop")
  const clear = indexOf(lines, isCommand("clear_queue"))
  const end = indexOf(lines, isResponseTo(lines[clear]!.record.id), clear)
  return piBetween(lines, clear, end).map((r) =>
    r.type === "response"
      ? { ...r, id: command.id, data: { steering, followUp: [] } }
      : r
  )
}

/** pi's records as its model ends a turn and it reads the oldest steer. */
function reading(steer: string, reply: string) {
  const lines = fixture("steer")
  const sent = indexOf(
    lines,
    (l) => isCommand("prompt")(l) && "streamingBehavior" in l.record
  )
  const accepted = indexOf(lines, isResponseTo(lines[sent]!.record.id), sent)
  const settled = indexOf(lines, isSettled, accepted)
  const answered = lines
    .slice(accepted, settled)
    .findLast(
      (l) =>
        l.record.type === "message_end" &&
        (l.record.message as Rec).role === "assistant"
    )!
  const captured = (
    (answered.record.message as Rec).content as { text: string }[]
  )[0]!.text
  const swaps = new Map([
    [String(lines[sent]!.record.message), steer],
    [captured, reply],
  ])
  return piBetween(lines, accepted, settled).map((r) => swap(r, swaps))
}

/** A child's replies, independent of whether its transport is stdio or in memory. */
export function replay(sessionId: string, claim: () => Script | undefined) {
  let abortTail: Rec[] | undefined
  /** Steers pi holds, unread. */
  const steering: string[] = []
  const respond = (command: Rec, fields: object) => [
    { id: command.id, type: "response", command: command.type, ...fields },
  ]

  const answer = (command: Rec): Rec[] => {
    switch (command.type) {
      case "get_state": {
        const lines = fixture("start")
        const captured =
          lines[
            indexOf(
              lines,
              isResponseTo(lines.find(isCommand("get_state"))?.record.id)
            )
          ]!
        const data = captured.record.data as Record<string, unknown>
        return respond(command, {
          success: true,
          data: {
            ...data,
            sessionId,
            sessionFile: String(data.sessionFile).replace(
              String(data.sessionId),
              sessionId
            ),
          },
        })
      }
      case "prompt": {
        if (abortTail && command.streamingBehavior)
          steering.push(String(command.message))
        if (abortTail)
          return command.streamingBehavior
            ? queued(command)
            : respond(command, {
                success: false,
                error: "Agent is already processing",
              })
        const script = claim() ?? { reply: "Done." }
        if ("reply" in script) return replying(command, script.reply)
        const { head, tail } = working(command)
        abortTail = tail
        return head
      }
      case "clear_queue":
        return clearing(command, steering.splice(0))
      case "abort": {
        const tail = abortTail
        abortTail = undefined
        return tail
          ? tail.map((r) =>
              r.type === "response" ? { ...r, id: command.id } : r
            )
          : respond(command, { success: true })
      }
      default:
        return respond(command, {
          success: false,
          error: `Unknown command: ${command.type}`,
        })
    }
  }
  return Object.assign(answer, {
    /**
     * The working model ends its turn: pi reads the oldest steer, the
     * model answers it with `reply`, and the Run settles.
     */
    finishTurn(reply: string): Rec[] {
      const steer = steering.shift()
      if (!abortTail || steer === undefined)
        throw new Error("The stand-in has no Run with a steer to finish")
      abortTail = undefined
      return reading(steer, reply)
    },
  })
}
