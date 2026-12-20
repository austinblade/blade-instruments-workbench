import {
  emptyConversation,
  type ClientMessage,
  type HostEndpoint,
  type HostMessage,
  type LoggedEvent,
} from "@workbench/host-api"
import { expect, test } from "vitest"

import { HostClient } from "./client.ts"
import { inMemoryTransport } from "./transport.ts"

/**
 * A Host that knows one Session with a few Events, enough to see the
 * client catch up. It replays from any Position on its own Epoch.
 */
function tinyHost(epoch = "e1") {
  const events: LoggedEvent[] = []
  const sends = new Set<(m: HostMessage) => void>()
  const host = {
    epoch,
    attaches: [] as ClientMessage["command"][],
    add(text: string) {
      const event: LoggedEvent = {
        sessionId: "s1",
        epoch: host.epoch,
        sequence: events.length + 1,
        event: { type: "message_text", messageId: "m", text },
      }
      events.push(event)
      for (const send of sends) send({ type: "event", event })
    },
    endpoint: {
      connect(send) {
        sends.add(send)
        send({ type: "hello", epoch: host.epoch })
        return {
          receive({ id, command }) {
            host.attaches.push(command)
            if (command.type === "list_sessions")
              return send({ type: "reply", id, result: { sessions: [] } })
            if (command.type !== "attach")
              return send({ type: "reply", id, result: {} })
            const from = command.from
            const result =
              from && from.epoch === host.epoch
                ? {
                    kind: "replay",
                    events: events.filter((e) => e.sequence > from.sequence),
                  }
                : {
                    kind: "fresh",
                    position: { epoch: host.epoch, sequence: events.length },
                    conversation: emptyConversation,
                  }
            send({ type: "reply", id, result })
          },
          close: () => void sends.delete(send),
        }
      },
    } satisfies HostEndpoint,
  }
  return host
}

const text = (client: { conversation: { items: unknown[] } }) =>
  JSON.stringify(client.conversation.items)

test("a lost link reconnects, and the Session catches up by replay", async () => {
  const host = tinyHost()
  const transport = inMemoryTransport(host.endpoint)
  const client = new HostClient(transport, { retry: [5] })
  const attachment = await client.attach("s1")
  host.add("one ")
  await expect.poll(() => text(attachment)).toContain("one")

  transport.unreachable = true
  transport.drop()
  expect(client.status).toBe("lost")
  host.add("two")
  transport.unreachable = false

  await expect.poll(() => text(attachment)).toContain("one two")
  expect(attachment.lastCatchUp?.kind).toBe("replay")
  expect(client.status).toBe("open")
})

test("a new Epoch means a fresh state, not a replay", async () => {
  const host = tinyHost()
  const transport = inMemoryTransport(host.endpoint)
  const client = new HostClient(transport, { retry: [5] })
  const attachment = await client.attach("s1")
  host.epoch = "e2"
  transport.drop()
  await expect.poll(() => client.epoch).toBe("e2")
  await expect.poll(() => attachment.position?.epoch).toBe("e2")
  expect(attachment.lastCatchUp?.kind).toBe("fresh")
})

test("a detached Session reattaches from the last Sequence it saw", async () => {
  const host = tinyHost()
  const client = new HostClient(inMemoryTransport(host.endpoint))
  const attachment = await client.attach("s1")
  host.add("one ")
  await expect.poll(() => attachment.position?.sequence).toBe(1)
  await attachment.detach()
  host.add("two")
  await attachment.reattach()
  expect(host.attaches.at(-1)).toEqual({
    type: "attach",
    sessionId: "s1",
    from: { epoch: "e1", sequence: 1 },
  })
  expect(text(attachment)).toContain("one two")
})

test("a closed Client stops reconnecting", async () => {
  const host = tinyHost()
  const transport = inMemoryTransport(host.endpoint)
  const client = new HostClient(transport, { retry: [5] })
  await client.listSessions()
  await client.close()
  transport.drop()
  await new Promise((done) => setTimeout(done, 20))
  expect(client.status).toBe("closed")
})
