import { z } from "zod"

import { Conversation, Status } from "./conversation.ts"
import { LoggedEvent, Position, SessionId } from "./events.ts"

/*
 * What a Client and a Host say to each other over one connection
 * (adr/0001). A Client sends commands, each with an id; the Host answers
 * each by its id, and pushes Events and the Session list as they change.
 */

/** A Session as the Rail lists it: its Project, its name and its Status. */
export const SessionSummary = z.object({
  id: SessionId,
  /** The Project's folder on the Host, as an absolute path. */
  project: z.string(),
  /** Its first Prompt, or null before there is one. */
  name: z.string().nullable(),
  status: Status,
})
export type SessionSummary = z.infer<typeof SessionSummary>

/**
 * How an attaching Client catches up: by replay of what it missed, on the
 * same Epoch and within the Event Log's window; or else from a fresh state,
 * the conversation as of `position`.
 */
export const CatchUp = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("replay"), events: z.array(LoggedEvent) }),
  z.object({
    kind: z.literal("fresh"),
    position: Position,
    conversation: Conversation,
  }),
])
export type CatchUp = z.infer<typeof CatchUp>

// ---- Commands, and what each answers ---------------------------------------

export const Command = z.discriminatedUnion("type", [
  /** Open a Session in a Project: `project` is a folder on the Host. */
  z.object({ type: z.literal("open_session"), project: z.string().min(1) }),
  z.object({
    type: z.literal("prompt"),
    sessionId: SessionId,
    text: z.string().min(1),
  }),
  z.object({ type: z.literal("list_sessions") }),
  /** Follow a Session, from the last Position seen if there is one. */
  z.object({
    type: z.literal("attach"),
    sessionId: SessionId,
    from: Position.optional(),
  }),
  z.object({ type: z.literal("detach"), sessionId: SessionId }),
  /**
   * The Stop command: the Host answers, lets every Client go and exits
   * (adr/0001). Its Sessions stop with it.
   */
  z.object({ type: z.literal("stop_host") }),
])
export type Command = z.infer<typeof Command>
export type CommandType = Command["type"]

export const Results = {
  open_session: z.object({ sessionId: SessionId }),
  prompt: z.object({}),
  list_sessions: z.object({ sessions: z.array(SessionSummary) }),
  attach: CatchUp,
  detach: z.object({}),
  stop_host: z.object({}),
} satisfies Record<CommandType, z.ZodType>
export type ResultOf<T extends CommandType> = z.infer<(typeof Results)[T]>

// ---- The messages on the wire ----------------------------------------------

export const ClientMessage = z.object({
  id: z.number().int().nonnegative(),
  command: Command,
})
export type ClientMessage = z.infer<typeof ClientMessage>

export const HostMessage = z.discriminatedUnion("type", [
  /** The first message on a connection: which run of the Host this is. */
  z.object({ type: z.literal("hello"), epoch: z.string().min(1) }),
  z.object({ type: z.literal("reply"), id: z.number(), result: z.unknown() }),
  z.object({ type: z.literal("failed"), id: z.number(), error: z.string() }),
  z.object({ type: z.literal("event"), event: LoggedEvent }),
  /** Every Session, whenever one opens or changes its name or Status. */
  z.object({ type: z.literal("sessions"), sessions: z.array(SessionSummary) }),
])
export type HostMessage = z.infer<typeof HostMessage>

/**
 * The Host's side of one connection, whatever carries it: it receives what
 * the Client sends, and says things back through the `send` it was given.
 */
export type HostConnection = {
  receive(message: ClientMessage): void
  close(): void
}
/** A Host, as a transport reaches it: one HostConnection per Client. */
export type HostEndpoint = {
  connect(send: (message: HostMessage) => void): HostConnection
}
