import type { ExtensionManifest } from "@workbench/extension-api"

export const DESIGN_BOARD_EXTENSION_ID = "design-board"
export const DESIGN_BOARD_VIEW_ID = "board"
export const DESIGN_TOOL = "design"
/** The Setting that names the Project's Design Folder. */
export const DESIGN_FOLDER_SETTING = "folder"
export const DEFAULT_DESIGN_FOLDER = ".agents/designs"

/** The Tool's actions. `check` comes with its own ADR (adr/0014). */
export const DESIGN_ACTIONS = [
  "designs",
  "open",
  "new",
  "duplicate",
  "list",
  "read",
  "create",
  "update",
  "remove",
  "comments",
  "reply",
] as const
export type DesignAction = (typeof DESIGN_ACTIONS)[number]

export const TWEAK_KINDS = [
  "color",
  "choice",
  "toggle",
  "number",
  "text",
] as const

const str = (description: string) => ({ type: "string", description })
const num = (description: string) => ({ type: "number", description })

const tweakSchema = {
  type: "object",
  description:
    "A control the person adjusts beside the Artboard, applied live without a turn. The page reads it as the CSS variable `--tweak-<key>` (a number gets its `unit`, a toggle is 1 or 0) and as `window.designTweaks[key]`, and hears a `tweaks` event on `window` when one changes.",
  properties: {
    key: str(
      "A name like accentColor; the CSS variable is --tweak-accentColor."
    ),
    label: str("What the control is labelled; the key when absent."),
    kind: { type: "string", enum: [...TWEAK_KINDS] },
    default: {
      description:
        "Its value until the person changes it: a string, number or boolean by kind.",
    },
    options: {
      type: "array",
      items: { type: "string" },
      description: "choice: the values (two or more); color: preset swatches.",
    },
    min: num("number: the slider's least value."),
    max: num("number: the slider's greatest value."),
    step: num("number: the slider's step."),
    unit: str("number: appended in the CSS variable, e.g. px."),
  },
  required: ["key", "kind", "default"],
}

const artboardFields = {
  name: str(
    "The Artboard's name, shown above it: Home, Pricing — mobile. new, duplicate: the Design's name."
  ),
  html: str(
    "A whole HTML document: <!doctype html>, inline <style>, any <script>. Replaces what is there."
  ),
  width: num(
    "Viewport width in CSS pixels: 1440 desktop, 1280 laptop (default), 768 tablet, 390 phone."
  ),
  height: num(
    "Viewport height in CSS pixels. Default 800; content taller than it scrolls."
  ),
  x: num(
    "Left edge on the board. Omit to place it right of the last Artboard."
  ),
  y: num("Top edge on the board."),
  tweaks: {
    type: "array",
    items: tweakSchema,
    description: "The Artboard's Tweaks; on update, replaces them all.",
  },
}

export const designBoardManifest: ExtensionManifest = {
  id: DESIGN_BOARD_EXTENSION_ID,
  name: "Design board",
  description:
    "The Agent designs screens as live HTML Artboards in the Canvas, which you can pan, present, tweak and comment on.",
  enabledByDefault: true,
  views: [{ id: DESIGN_BOARD_VIEW_ID, label: "Design" }],
  settings: [
    {
      key: DESIGN_FOLDER_SETTING,
      label: "Design folder",
      description:
        "Where this Project keeps its Designs, inside the Project so they can be committed. Undo history stays in the Host's State Dir.",
      kind: "project-folder",
      default: DEFAULT_DESIGN_FOLDER,
    },
  ],
  tools: [
    {
      name: DESIGN_TOOL,
      label: "Design",
      description:
        "Design screens as HTML Artboards on this Session's Current Design: a document of the Project, kept in its Design Folder, which the person sees in the Canvas and can pan, zoom, present, tweak and comment on. `designs` lists the Project's Designs; `open` makes Design `id` this Session's Current Design; `new` starts an empty Design called `name` and makes it current; `duplicate` copies Design `id` (the current one when absent) as `name`, and `open: true` makes the copy current. The rest act on the Current Design: `create` takes `artboards` (each a `name` and a whole HTML document in `html`, optional `width`, `height`, `tweaks`), and makes a Design named for the first when there is none; `read` returns one Artboard's html by `id`; `update` takes an `id` and any of `name`, `html` (whole), `edits` (find-and-replace, each `oldText` exactly once), `tweaks`, `x`, `y`, `width`, `height`; `remove` takes an `id`; `list` shows every Artboard with its id and Tweak values; `comments` lists the person's Design Comments; `reply` answers Design Comment `id` with `text`, and `resolve: true` closes it. A message that starts \"Design Comment on\" came from the board: make the change, then `reply` to it and resolve it.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: [...DESIGN_ACTIONS] },
          artboards: {
            type: "array",
            description: "create: the Artboards to add, in order.",
            items: {
              type: "object",
              properties: artboardFields,
              required: ["name", "html"],
            },
          },
          id: str(
            "open, duplicate: the Design's id; read, update, remove: the Artboard's id; reply: the Design Comment's id."
          ),
          edits: {
            type: "array",
            description:
              "update: find-and-replace edits to the html, applied in order.",
            items: {
              type: "object",
              properties: {
                oldText: str("Text that occurs exactly once."),
                newText: str("What replaces it."),
              },
              required: ["oldText", "newText"],
            },
          },
          text: str("reply: what to say in the Design Comment's thread."),
          resolve: {
            type: "boolean",
            description: "reply: close the Design Comment as done.",
          },
          open: {
            type: "boolean",
            description:
              "duplicate: make the copy this Session's Current Design.",
          },
          ...artboardFields,
        },
        required: ["action"],
      },
    },
  ],
}
