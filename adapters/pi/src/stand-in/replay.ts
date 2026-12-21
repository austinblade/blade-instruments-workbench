import {
  fixture,
  indexOf,
  piBetween,
  swap,
  type Line,
  type Rec,
} from "./fixtures.ts"
import type { Script } from "./script.ts"
import { clampThinking, type ThinkingLevel } from "@workbench/agent-runtime"

const isCommand = (type: string) => (l: Line) =>
  l.from === "adapter" && l.record.type === type
const isSettled = (l: Line) => l.record.type === "agent_settled"
const isResponseTo = (id: unknown) => (l: Line) =>
  l.from === "pi" && l.record.type === "response" && l.record.id === id

/**
 * pi's records for a Prompt answered at once, with this reply's text, after
 * thinking `think` if there is any.
 */
function replying(command: Rec, reply: string, think?: string): Rec[] {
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
  return saying(records, swaps, reply, think).map((record) =>
    record.type === "response" ? { ...record, id: command.id } : record
  )
}

/**
 * `records` with `swaps` made, and the model's streamed text as `reply`'s
 * words, however the capture streamed its own; first its thinking, as pi's
 * json.md says a thinking block streams, if it thinks.
 */
function saying(
  records: Rec[],
  swaps: Map<string, string>,
  reply: string,
  think?: string
) {
  let streamed = false
  const words = (text: string) => text.match(/\S+\s*/g) ?? [text]
  return records.flatMap((record) => {
    const update = record.assistantMessageEvent as Rec | undefined
    if (update?.type !== "text_delta") return [swap(record, swaps)]
    if (streamed) return []
    streamed = true
    const as = (event: Rec) => ({ ...record, assistantMessageEvent: event })
    const thinking = think
      ? [
          as({ type: "thinking_start", contentIndex: 0 }),
          ...words(think).map((delta) =>
            as({ type: "thinking_delta", contentIndex: 0, delta })
          ),
          as({ type: "thinking_end", contentIndex: 0, content: think }),
        ]
      : []
    return [
      ...thinking,
      ...words(reply).map((delta) => as({ ...update, delta })),
    ]
  })
}

/**
 * pi's records for a Prompt whose tool asks the person to choose: up to
 * its dialog, then, once answered, the rest of the Run, where the model
 * says the answer (or "No answer").
 */
function asking(command: Rec, ask: { title: string; options: string[] }) {
  const lines = fixture("ask")
  const prompt = indexOf(lines, isCommand("prompt"))
  const request = indexOf(
    lines,
    (l) => l.record.type === "extension_ui_request",
    prompt
  )
  const response = indexOf(lines, isCommand("extension_ui_response"), request)
  const settled = indexOf(lines, isSettled, response)
  const id = `${String(command.id)}-dialog`
  const swaps = new Map([
    [String(lines[prompt]!.record.message), String(command.message)],
    [String(lines[request]!.record.title), ask.title],
  ])
  const head = piBetween(lines, prompt, request).map((r) => {
    if (r.type === "response") return { ...r, id: command.id }
    if (r.type === "extension_ui_request")
      return { ...r, id, title: ask.title, options: ask.options }
    return swap(r, swaps)
  })
  const told = String(lines[response]!.record.value)
  const said = lines
    .slice(response, settled)
    .findLast(
      (l) =>
        l.record.type === "message_end" &&
        (l.record.message as Rec).role === "assistant"
    )!
  const captured = (
    (said.record.message as Rec).content as { text: string }[]
  )[0]!.text
  // What pi wrote after the answer, but for its responses to the
  // adapter's own commands, which the replay answers as they come.
  const tail = (answer: string) =>
    saying(
      piBetween(lines, response, settled).filter((r) => r.type !== "response"),
      new Map([
        [told, answer],
        [captured, answer],
      ]),
      answer
    )
  return { head, dialog: { id, tail } }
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

/** pi's recorded answer to a model or usage command, as `command`'s. */
function recorded(command: Rec, data?: (captured: Rec) => unknown): Rec[] {
  const lines = fixture("model")
  const response = lines.find(
    (l) =>
      l.from === "pi" &&
      l.record.type === "response" &&
      l.record.command === command.type
  )!.record
  return [
    {
      ...response,
      id: command.id,
      ...(data ? { data: data(response.data as Rec) } : {}),
    },
  ]
}

/** The Models a stand-in's pi knows, by provider and id: their levels. */
export type Catalog = (
  provider: string,
  id: string
) => ThinkingLevel[] | undefined

/** A child's replies, independent of whether its transport is stdio or in memory. */
export function replay(
  sessionId: string,
  claim: () => Script | undefined,
  catalog: Catalog = () => undefined
) {
  let abortTail: Rec[] | undefined
  /** What it runs on: none until one is chosen, as with no Account. */
  let model: { provider: string; id: string; levels: ThinkingLevel[] } | null =
    null
  let thinking: ThinkingLevel = "off"
  /** Steers pi holds, unread. */
  const steering: string[] = []
  /** The dialog pi waits on, and what follows its answer. */
  let dialog: ReturnType<typeof asking>["dialog"] | undefined
  const respond = (command: Rec, fields: object) => [
    { id: command.id, type: "response", command: command.type, ...fields },
  ]

  /** What it runs on, and what it has used. */
  const answerModel = (command: Rec): Rec[] | undefined => {
    switch (command.type) {
      case "set_model": {
        const provider = String(command.provider)
        const id = String(command.modelId)
        const levels = catalog(provider, id)
        if (!levels)
          return respond(command, {
            success: false,
            error: `Model not found: ${provider}/${id}`,
          })
        model = { provider, id, levels }
        thinking = clampThinking(levels, thinking)
        return recorded(command, (data) => ({ ...data, provider, id }))
      }
      case "set_thinking_level":
        thinking = clampThinking(
          model?.levels ?? ["off"],
          command.level as ThinkingLevel
        )
        return recorded(command)
      case "get_session_stats":
        return recorded(command, (data) => ({ ...data, sessionId }))
    }
  }

  /** A Prompt: a Run starts on it, or pi takes it as a steer, or refuses. */
  const prompted = (command: Rec): Rec[] => {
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
    if ("reply" in script) return replying(command, script.reply, script.think)
    if ("ask" in script) {
      const ask = asking(command, script.ask)
      dialog = ask.dialog
      return ask.head
    }
    const { head, tail } = working(command)
    abortTail = tail
    return head
  }

  /** The person answered a dialog. pi drops an answer it doesn't wait on. */
  const answered = (command: Rec): Rec[] => {
    const open = dialog
    if (!open || open.id !== command.id) return []
    dialog = undefined
    return open.tail(command.cancelled ? "No answer" : String(command.value))
  }

  const answer = (command: Rec): Rec[] => {
    const aboutModel = answerModel(command)
    if (aboutModel) return aboutModel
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
            model: model
              ? {
                  ...(data.model as Rec),
                  provider: model.provider,
                  id: model.id,
                }
              : undefined,
            thinkingLevel: thinking,
            sessionId,
            sessionFile: String(data.sessionFile).replace(
              String(data.sessionId),
              sessionId
            ),
          },
        })
      }
      case "prompt":
        return prompted(command)
      case "extension_ui_response":
        return answered(command)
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
