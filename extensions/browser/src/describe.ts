import type { BrowserControl, BrowserReading } from "@workbench/host-api"

/* A Page as the Agent reads it, and what it does to one in a person's words. */

function controlLine({ number, role, name, value, states }: BrowserControl) {
  const said = [
    `[${number}] ${role} ${JSON.stringify(name)}`,
    ...(value ? [`= ${JSON.stringify(value)}`] : []),
    ...(states.length ? [`(${states.join(", ")})`] : []),
  ]
  return said.join(" ")
}

/** The Page in full: what the tools answer with. */
export function pageText(page: BrowserReading) {
  const origin = originOf(page.url)
  const lines = [`${page.title || "Untitled"} — ${page.url}`]
  for (const note of page.notes) lines.push(`Note: ${note}`)
  lines.push("", page.text || "(The page shows no text.)")
  if (page.truncated) lines.push("[The text was cut at the Browser's limit.]")
  lines.push("", `Controls (${page.controls.length + page.moreControls}):`)
  for (const control of page.controls) {
    const elsewhere = control.site !== origin ? ` on ${control.site}` : ""
    lines.push(controlLine(control) + elsewhere)
  }
  if (page.moreControls)
    lines.push(`…and ${page.moreControls} more, not listed.`)
  if (page.console.length) {
    lines.push("", `Console (${page.console.length}):`)
    for (const { level, message, source } of page.console)
      lines.push(`[${level}] ${message}${source ? ` (${source})` : ""}`)
  } else lines.push("", "Console: no warnings or errors.")
  return lines.join("\n")
}

export function originOf(url: string) {
  try {
    return new URL(url).origin
  } catch {
    return ""
  }
}

const short = (text: string) =>
  text.length > 40 ? `${text.slice(0, 39)}…` : text

/** A control as a person knows it: “Add entry”, or what it is. */
export const named = ({ name, role }: Pick<BrowserControl, "name" | "role">) =>
  name ? `“${short(name)}”` : `a ${role}`
