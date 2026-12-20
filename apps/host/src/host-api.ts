import {
  ClientMessage,
  type Command,
  type HostEndpoint,
  type HostMessage,
} from "@workbench/host-api"
import type { Attachment, Sessions } from "@workbench/sessions"

export type HostApiOptions = {
  sessions: Sessions
  epoch: string
  /** A Project's folder as a Client named it, as an absolute path; or throw. */
  resolveProject(path: string): Promise<string>
  /** Stop this Host, once the Stop command's answer is on its way. */
  stop(): void
}

type Send = (message: HostMessage) => void

/**
 * The Host API, served to each connected Client: commands in, answers,
 * Events and the Session list out. Closing a connection detaches it from
 * every Session; the Sessions run on.
 */
export function hostApi(options: HostApiOptions): HostEndpoint {
  return {
    connect(send) {
      const attached = new Map<string, Attachment>()
      send({ type: "hello", epoch: options.epoch })
      send({ type: "sessions", sessions: options.sessions.list() })
      const unwatch = options.sessions.watch((sessions) =>
        send({ type: "sessions", sessions })
      )
      return {
        receive(raw) {
          const parsed = ClientMessage.safeParse(raw)
          if (!parsed.success) {
            const id = (raw as { id?: unknown })?.id
            if (typeof id === "number")
              send({ type: "failed", id, error: "Not a Host API command" })
            return
          }
          const { id, command } = parsed.data
          run(command, { ...options, send, attached }).then(
            (result) => {
              if (result !== undefined) send({ type: "reply", id, result })
            },
            (error: Error) => send({ type: "failed", id, error: error.message })
          )
        },
        close() {
          unwatch()
          for (const attachment of attached.values()) attachment.detach()
          attached.clear()
        },
      }
    },
  }
}

type Context = HostApiOptions & {
  send: Send
  attached: Map<string, Attachment>
}

async function run(command: Command, context: Context) {
  const { sessions, send, attached } = context
  switch (command.type) {
    case "open_session": {
      const project = await context.resolveProject(command.project)
      return { sessionId: (await sessions.open(project)).id }
    }
    case "prompt":
      await sessions.prompt(command.sessionId, command.text)
      return {}
    case "list_sessions":
      return { sessions: sessions.list() }
    case "attach": {
      const { sessionId, from } = command
      attached.get(sessionId)?.detach()
      const attachment = sessions.attach(sessionId, from, (event) =>
        send({ type: "event", event })
      )
      attached.set(sessionId, attachment)
      return attachment.catchUp
    }
    case "detach":
      attached.get(command.sessionId)?.detach()
      attached.delete(command.sessionId)
      return {}
    case "stop_host":
      // After this turn, so the answer is sent before the sockets go.
      setTimeout(context.stop, 0)
      return {}
  }
}
