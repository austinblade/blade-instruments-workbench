/*
 * The board's pure half: what a page is told about its Tweaks, and the
 * Prompt a Design Comment or a text edit becomes. No React.
 *
 * Ported from driver's design `gui/model.ts`. A Prompt about a Design
 * Comment starts "Design Comment on", which the Tool's description tells
 * the Agent came from the board.
 */

import {
  tweakValues,
  type Artboard,
  type DesignComment,
  type ElementRef,
} from "./design.ts"

/** The CSS variables a page's Tweaks set: a number with its unit, a toggle as 1 or 0. */
export function tweakVars(artboard: Artboard): Record<string, string> {
  const values = tweakValues(artboard)
  const vars: Record<string, string> = {}
  for (const tweak of artboard.tweaks ?? []) {
    const value = values[tweak.key]
    vars[`--tweak-${tweak.key}`] =
      typeof value === "boolean"
        ? value
          ? "1"
          : "0"
        : tweak.kind === "number"
          ? `${value}${tweak.unit ?? ""}`
          : String(value)
  }
  return vars
}

/** What a frame is told about an Artboard's Tweaks. */
export const frameTweaks = (artboard: Artboard) => ({
  values: tweakValues(artboard),
  vars: tweakVars(artboard),
})

/** An element as a Prompt names it: its screen, its selector, its text. */
export function elementLine(element: ElementRef | undefined): string {
  if (!element) return ""
  const screen = element.label ? ` in screen "${element.label}"` : ""
  const text = element.text ? ` with text "${element.text}"` : ""
  return `<${element.tag}> \`${element.selector}\`${screen}${text}`
}

type Named = Pick<Artboard, "id" | "name">

/**
 * What the Agent reads for a Design Comment sent to it: enough to find the
 * element in the html and to answer in the thread, which is how the person
 * sees the reply beside the pin.
 */
export function commentPrompt(
  comment: Pick<DesignComment, "id" | "text" | "element">,
  artboard: Named,
  design: string
): string {
  return [
    `Design Comment on "${artboard.name}" (Artboard ${artboard.id}) in Design "${design}", Design Comment ${comment.id}:`,
    "",
    comment.text,
    "",
    `On: ${elementLine(comment.element) || "the Artboard"}.`,
    `Make the change, then reply to Design Comment ${comment.id} with the design tool and resolve it.`,
  ].join("\n")
}

/** What the Agent reads for the person's reply in a thread it is part of. */
export function replyPrompt(
  comment: Pick<DesignComment, "id" | "text">,
  reply: string,
  artboard: Named,
  design: string
): string {
  return [
    `Design Comment on "${artboard.name}" (Artboard ${artboard.id}) in Design "${design}": a reply on Design Comment ${comment.id} ("${comment.text}"):`,
    "",
    reply,
    "",
    `Act on it if it asks for a change, then answer in Design Comment ${comment.id}'s thread with the design tool.`,
  ].join("\n")
}

/** What the Agent reads for a text edit the board couldn't apply itself. */
export function textEditPrompt(
  edit: { before: string; after: string; element: ElementRef },
  artboard: Named,
  design: string
): string {
  return [
    `In "${artboard.name}" (Artboard ${artboard.id}) of Design "${design}" on the Design Board, I edited the text of ${elementLine(edit.element)}.`,
    `Before: ${JSON.stringify(edit.before)}`,
    `After: ${JSON.stringify(edit.after)}`,
    "Apply that to the Artboard's html.",
  ].join("\n")
}

const escapeText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/**
 * The text edit as a find-and-replace on the source, when the page's text
 * is there verbatim exactly once: a heading, a button label. Text the page
 * built in script, or that spans markup, is not, and goes to the Agent.
 */
export function directEdit(
  html: string,
  before: string,
  after: string
): { oldText: string; newText: string } | undefined {
  const oldText = before.trim()
  if (!oldText || oldText.includes("<")) return undefined
  const at = html.indexOf(oldText)
  if (at === -1 || html.indexOf(oldText, at + 1) !== -1) return undefined
  return { oldText, newText: escapeText(after.trim()) }
}

/** Design Comments numbered as their pins are: in the order they were made, per Artboard. */
export function numbered(
  comments: readonly DesignComment[],
  artboard: string
): { comment: DesignComment; n: number }[] {
  return comments
    .filter((c) => c.artboard === artboard)
    .map((comment, i) => ({ comment, n: i + 1 }))
}

/** A new Design Comment's id. */
export const commentId = () => `m${crypto.randomUUID().slice(0, 8)}`

/** How long ago `at` was, as the library and the History say it. */
export function ago(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 45) return "just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return "yesterday"
  if (days < 7) return `${days} days ago`
  return new Date(at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  })
}
