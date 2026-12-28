import { z } from "zod"

import { SessionId } from "./events.ts"

/*
 * The Browser over the Host API (adr/0015): Desktop lends the Host its
 * Browser, and the Host asks it to open, read and act on a Session's Page.
 * An ask is answered by the Client that lent the Browser. None of it is an
 * Event: it isn't kept, nor replayed.
 */

/** Something on a Page the Agent can act on, by its number. */
export const BrowserControl = z.object({
  /** Its number: the same for as long as it is on the Page. */
  number: z.number().int().positive(),
  /** What it is, as assistive technology says it: "button", "textbox". */
  role: z.string(),
  name: z.string(),
  value: z.string().optional(),
  /** What is true of it: "checked", "disabled", "expanded". */
  states: z.array(z.string()),
  /** The origin of the document it is in: a frame's can be another site's. */
  site: z.string(),
})
export type BrowserControl = z.infer<typeof BrowserControl>

/** A picture, base64. */
export const BrowserPicture = z.object({
  mimeType: z.string(),
  data: z.string(),
})
export type BrowserPicture = z.infer<typeof BrowserPicture>

/** What a Page shows, as the Agent reads it. */
export const BrowserReading = z.object({
  url: z.string(),
  title: z.string(),
  text: z.string(),
  /** Whether `text` was cut at the Browser's limit. */
  truncated: z.boolean(),
  /** Its recent warnings and errors, oldest first. */
  console: z.array(
    z.object({
      level: z.enum(["warning", "error"]),
      message: z.string(),
      source: z.string().optional(),
    })
  ),
  controls: z.array(BrowserControl),
  /** How many more controls it has than are listed. */
  moreControls: z.number().int().nonnegative(),
  /** What happened that the Page itself doesn't show: a dialog dismissed. */
  notes: z.array(z.string()),
  screenshot: BrowserPicture.optional(),
})
export type BrowserReading = z.infer<typeof BrowserReading>

const control = z.number().int().positive()

/** One thing done to a Page, as a person would with a mouse and keyboard. */
export const BrowserAct = z.discriminatedUnion("action", [
  z.object({ action: z.literal("click"), control }),
  z.object({ action: z.literal("hover"), control }),
  /** Replace what a field holds with `text`. */
  z.object({ action: z.literal("type"), control, text: z.string() }),
  /** Press `key`, such as "Enter" or "Shift+Tab", with the control focused. */
  z.object({ action: z.literal("press"), control, key: z.string().min(1) }),
  /** Choose the option that reads `option`. */
  z.object({ action: z.literal("select"), control, option: z.string() }),
  z.object({
    action: z.literal("scroll"),
    direction: z.enum(["up", "down"]),
  }),
])
export type BrowserAct = z.infer<typeof BrowserAct>

/** What the Host asks of a Session's Page. Each is answered by a reading. */
export const BrowserAsk = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("open"), url: z.string() }),
  z.object({
    kind: z.literal("go"),
    to: z.enum(["back", "forward", "reload"]),
  }),
  z.object({ kind: z.literal("read"), screenshot: z.boolean() }),
  z.object({
    kind: z.literal("act"),
    act: BrowserAct,
    /** The origin it may be done on: anywhere else, nothing is done. */
    site: z.string(),
    /** Whether to accept a dialog the Page asks with; dismissed if not. */
    acceptDialogs: z.boolean(),
  }),
  z.object({
    kind: z.literal("wait"),
    /** Wait until the Page shows this. */
    text: z.string().optional(),
    /** Wait until the Page no longer shows this. */
    gone: z.string().optional(),
    /** Wait until its address contains this. */
    address: z.string().optional(),
    seconds: z.number().positive(),
  }),
])
export type BrowserAsk = z.infer<typeof BrowserAsk>

/** The Page as it is once an ask is done, or why it wasn't. */
export const BrowserAnswer = z.union([
  z.object({ reading: BrowserReading }),
  z.object({ error: z.string() }),
])
export type BrowserAnswer = z.infer<typeof BrowserAnswer>

export const BrowserCommands = [
  /** This Client has a Browser the Host may ask, until it disconnects. */
  z.object({ type: z.literal("lend_browser") }),
  z.object({
    type: z.literal("answer_browser"),
    askId: z.string().min(1),
    answer: BrowserAnswer,
  }),
] as const

export const BrowserResults = {
  lend_browser: z.object({}),
  answer_browser: z.object({}),
} as const

export const BrowserMessages = [
  /** To the Client that lent its Browser: do `ask` to a Session's Page. */
  z.object({
    type: z.literal("browser_ask"),
    askId: z.string().min(1),
    sessionId: SessionId,
    ask: BrowserAsk,
  }),
  /** The Host no longer wants an ask's answer: stop where it is. */
  z.object({ type: z.literal("browser_cancel"), askId: z.string().min(1) }),
] as const
