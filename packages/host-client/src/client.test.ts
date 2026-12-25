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
 * client catch up. It replays from any Position on its own Epoch. As the
 * real Host does, a connection either follows the Session or doesn't:
 * attaching twice is following once, and one detach ends it.
 */
function tinyHost(epoch = "e1") {
  const events: LoggedEvent[] = []
  const sends = new Set<(m: HostMessage) => void>()
  const following = new Set<(m: HostMessage) => void>()
  const host = {
    epoch,
    attaches: [] as ClientMessage["command"][],
    /** Progress a replay carries, at the Position it ends on. */
    progress: undefined as LoggedEvent["event"] | undefined,
    add(text: string) {
      const event: LoggedEvent = {
        sessionId: "s1",
        epoch: host.epoch,
        sequence: events.length + 1,
        event: { type: "message_text", messageId: "m", text },
      }
      events.push(event)
      for (const send of following) send({ type: "event", event })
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
            if (command.type === "detach") following.delete(send)
            if (command.type === "attach") following.add(send)
            if (command.type !== "attach")
              return send({ type: "reply", id, result: {} })
            const from = command.from
            const result =
              from && from.epoch === host.epoch
                ? {
                    kind: "replay",
                    events: [
                      ...events.filter((e) => e.sequence > from.sequence),
                      ...(host.progress
                        ? [
                            {
                              sessionId: "s1",
                              epoch: host.epoch,
                              sequence: events.length,
                              event: host.progress,
                            },
                          ]
                        : []),
                    ],
                  }
                : {
                    kind: "fresh",
                    position: { epoch: host.epoch, sequence: events.length },
                    conversation: emptyConversation,
                  }
            send({ type: "reply", id, result })
          },
          close: () => {
            sends.delete(send)
            following.delete(send)
          },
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
  const hold = await client.attach("s1")
  host.add("one ")
  await expect.poll(() => text(hold)).toContain("one")

  transport.unreachable = true
  transport.drop()
  expect(client.status).toBe("lost")
  host.add("two")
  transport.unreachable = false

  await expect.poll(() => text(hold)).toContain("one two")
  expect(hold.lastCatchUp?.kind).toBe("replay")
  expect(client.status).toBe("open")
})

test("a new Epoch means a fresh state, not a replay", async () => {
  const host = tinyHost()
  const transport = inMemoryTransport(host.endpoint)
  const client = new HostClient(transport, { retry: [5] })
  const hold = await client.attach("s1")
  host.epoch = "e2"
  transport.drop()
  await expect.poll(() => client.epoch).toBe("e2")
  await expect.poll(() => hold.position?.epoch).toBe("e2")
  expect(hold.lastCatchUp?.kind).toBe("fresh")
})

test("a detached Session reattaches from the last Sequence it saw", async () => {
  const host = tinyHost()
  const client = new HostClient(inMemoryTransport(host.endpoint))
  const hold = await client.attach("s1")
  host.add("one ")
  await expect.poll(() => hold.position?.sequence).toBe(1)
  await hold.detach()
  host.add("two")
  await hold.reattach()
  expect(host.attaches.at(-1)).toEqual({
    type: "attach",
    sessionId: "s1",
    from: { epoch: "e1", sequence: 1 },
  })
  expect(text(hold)).toContain("one two")
})

test("Progress a replay carries is taken in, though no Event is missed", async () => {
  const host = tinyHost()
  const client = new HostClient(inMemoryTransport(host.endpoint))
  const hold = await client.attach("s1")
  host.add("one")
  await expect.poll(() => hold.position?.sequence).toBe(1)
  await hold.detach()
  host.progress = { type: "prompt_suggested", text: "commit this" }
  await hold.reattach()
  expect(hold.conversation.suggested).toBe("commit this")
  expect(hold.position?.sequence).toBe(1)
})

test("a Session two parts of a window follow stays followed until both let go", async () => {
  const host = tinyHost()
  const client = new HostClient(inMemoryTransport(host.endpoint))
  const first = await client.attach("s1")
  const second = await client.attach("s1")
  await first.detach()
  host.add("live")
  await expect.poll(() => text(second)).toContain("live")
  await second.detach()
  expect(host.attaches.filter((c) => c.type === "detach")).toHaveLength(1)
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
