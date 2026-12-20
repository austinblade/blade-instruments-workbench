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
  const swaps = new Map([
    [String(lines[prompt]!.record.message), String(command.message)],
  ])
  const head = piBetween(lines, prompt, abort - 1).map((r) =>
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

/** A child's replies, independent of whether its transport is stdio or in memory. */
export function replay(sessionId: string, claim: () => Script | undefined) {
  let abortTail: Rec[] | undefined
  const respond = (command: Rec, fields: object) => [
    { id: command.id, type: "response", command: command.type, ...fields },
  ]

  return (command: Rec): Rec[] => {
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
}
