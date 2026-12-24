import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"

/*
 * A local, OpenAI-compatible model server for the smoke: it streams
 * whatever it is told to, so the real pi has a model to talk to with no
 * network and no credentials. It records every request it answers.
 *
 *   model.next({ text: "Done." })                      a reply, word by word
 *   model.next({ think: "Hm.", text: "Done." })        thinking, then a reply
 *   model.next({ tool: "read", args: { path: "x" } })  a tool call
 *   model.next({ stall: true })                        streams, then waits
 *                                                      until the caller gives up
 *
 * A text or tool turn says it read `promptTokens` of context, 12 if not.
 */

export type Turn = (
  | { text: string; think?: string; wordDelay?: number }
  | { tool: string; args: Record<string, unknown> }
  | { stall: true }
) & { promptTokens?: number }

export type ModelRequest = {
  path: string
  model: string
  messages: unknown[]
  tools: string[]
}

export async function startFakeModel() {
  const turns: Turn[] = []
  const requests: ModelRequest[] = []
  let calls = 0
  let stalled: (() => void) | undefined

  const server = createServer((req, res) => {
    void (async () => {
      const body = JSON.parse(await read(req)) as {
        model: string
        messages: unknown[]
        tools?: { function: { name: string } }[]
      }
      const path = new URL(req.url ?? "/", "http://x").pathname
      requests.push({
        path,
        model: body.model,
        messages: body.messages,
        tools: (body.tools ?? []).map((t) => t.function.name),
      })
      if (!path.endsWith("/chat/completions")) {
        res.writeHead(404).end()
        return
      }
      const turn = turns.shift() ?? { text: "(the fake model has no turn)" }
      const id = `chatcmpl-fake-${++calls}`
      const chunk = (delta: object, finish: string | null = null) =>
        res.write(
          `data: ${JSON.stringify({
            id,
            object: "chat.completion.chunk",
            created: 1_766_000_000,
            model: body.model,
            choices: [{ index: 0, delta, finish_reason: finish }],
          })}\n\n`
        )
      res.writeHead(200, { "content-type": "text/event-stream" })
      chunk({ role: "assistant", content: "" })
      if ("stall" in turn) {
        chunk({ content: "Working" })
        await new Promise<void>((done) => {
          stalled = done
          res.once("close", done)
        })
        stalled = undefined
        if (!res.destroyed) finish(res, chunk, id, body.model, "stop")
        return
      }
      if ("tool" in turn) {
        chunk({
          tool_calls: [
            {
              index: 0,
              id: `call_fake_${calls}`,
              type: "function",
              function: {
                name: turn.tool,
                arguments: JSON.stringify(turn.args),
              },
            },
          ],
        })
        finish(res, chunk, id, body.model, "tool_calls", turn.promptTokens)
        return
      }
      for (const word of turn.think?.match(/\S+\s*/g) ?? []) {
        chunk({ reasoning_content: word })
        await sleep(turn.wordDelay ?? 5)
      }
      for (const word of turn.text.match(/\S+\s*/g) ?? [turn.text]) {
        chunk({ content: word })
        await sleep(turn.wordDelay ?? 5)
      }
      finish(res, chunk, id, body.model, "stop", turn.promptTokens)
    })().catch((error: unknown) => {
      res.writeHead(500).end(String(error))
    })
  })
  await new Promise<void>((listening) =>
    server.listen(0, "127.0.0.1", listening)
  )
  const { port } = server.address() as AddressInfo
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    next: (turn: Turn) => void turns.push(turn),
    /** Let a stalled turn end, as if the model had finished. */
    release: () => stalled?.(),
    close: () =>
      new Promise<void>((closed) => {
        server.closeAllConnections()
        server.close(() => closed())
      }),
  }
}

export type FakeModel = Awaited<ReturnType<typeof startFakeModel>>

function finish(
  res: import("node:http").ServerResponse,
  chunk: (delta: object, finish?: string | null) => void,
  id: string,
  model: string,
  reason: string,
  prompt = 12
) {
  chunk({}, reason)
  res.write(
    `data: ${JSON.stringify({
      id,
      object: "chat.completion.chunk",
      created: 1_766_000_000,
      model,
      choices: [],
      usage: {
        prompt_tokens: prompt,
        completion_tokens: 3,
        total_tokens: prompt + 3,
      },
    })}\n\n`
  )
  res.end("data: [DONE]\n\n")
}

async function read(req: IncomingMessage) {
  let body = ""
  for await (const chunk of req) body += String(chunk)
  return body
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
