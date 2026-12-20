import {
  HostMessage,
  type ClientMessage,
  type HostConnection,
  type HostEndpoint,
} from "@workbench/host-api"

/*
 * How a HostClient reaches a Host. The client never knows which: a
 * WebSocket to a Host's address, or a Host in the same process.
 */

/** One live connection to a Host. */
export type Link = {
  send(message: ClientMessage): void
  close(): void
}

export type LinkHandlers = {
  message(message: HostMessage): void
  /** The link is gone, from either side. Not called after `close()`. */
  lost(): void
}

export type Transport = {
  /** Connect, or reject if the Host can't be reached. */
  connect(handlers: LinkHandlers): Promise<Link>
}

/**
 * A WebSocket to a Host at `url` (its Host API's address, with the Pairing
 * token). Uses the platform's WebSocket: the browser's, or Node's.
 */
export function webSocketTransport(url: string | (() => string)): Transport {
  return {
    connect: (handlers) =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket(typeof url === "string" ? url : url())
        let open = false
        let closing = false
        socket.onopen = () => {
          open = true
          resolve({
            send: (message) => socket.send(JSON.stringify(message)),
            close: () => {
              closing = true
              socket.close()
            },
          })
        }
        socket.onmessage = ({ data }: MessageEvent) => {
          const parsed = HostMessage.safeParse(JSON.parse(String(data)))
          if (parsed.success) handlers.message(parsed.data)
        }
        socket.onclose = () => {
          if (!open) reject(new Error("The Host refused the connection"))
          else if (!closing) handlers.lost()
        }
      }),
  }
}

/** An in-memory transport, and the switch that drops its links. */
export type InMemoryTransport = Transport & {
  /** Lose every open link, as a network would. */
  drop(): void
  /** While true, connecting fails, as it would to a Host that's down. */
  unreachable: boolean
}

/**
 * A Host in the same process. Every message crosses as JSON and is checked
 * against the Host API, and arrives on a later turn, as over a socket.
 */
export function inMemoryTransport(host: HostEndpoint): InMemoryTransport {
  const links = new Set<() => void>()
  const transport: InMemoryTransport = {
    unreachable: false,
    drop: () => [...links].forEach((lose) => lose()),
    connect: async (handlers) => {
      if (transport.unreachable) throw new Error("The Host is unreachable")
      let live = true
      const later = (deliver: () => void) =>
        setTimeout(() => live && deliver(), 0)
      const connection: HostConnection = host.connect((message) => {
        const wire = JSON.stringify(message)
        later(() => handlers.message(HostMessage.parse(JSON.parse(wire))))
      })
      const end = () => {
        live = false
        links.delete(lose)
        connection.close()
      }
      const lose = () => {
        end()
        handlers.lost()
      }
      links.add(lose)
      return {
        send: (message) => {
          const wire = JSON.stringify(message)
          later(() => connection.receive(JSON.parse(wire)))
        },
        close: end,
      }
    },
  }
  return transport
}
