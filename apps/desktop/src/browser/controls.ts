import type { BrowserReading } from "@workbench/host-client"

import type { DevTools, Frame } from "./devtools.ts"

type Listed = BrowserReading["controls"][number]

/** A control as it was last read: what is listed, and where it is. */
export type Control = Listed & { frame: Frame; node: number }

type AxValue = { value?: unknown }
export type AxNode = {
  nodeId: string
  ignored: boolean
  role?: AxValue
  name?: AxValue
  value?: AxValue
  properties?: { name: string; value: AxValue }[]
  childIds?: string[]
  parentId?: string
  backendDOMNodeId?: number
}

/** What a person can act on, by the role assistive technology gives it. */
const ROLES = new Set([
  "button",
  "checkbox",
  "combobox",
  "link",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
  "treeitem",
])

/** What is worth saying of a control when it is true. */
const STATES = [
  "disabled",
  "checked",
  "pressed",
  "selected",
  "expanded",
  "readonly",
  "required",
  "focused",
]

/** How many controls a reading lists. */
const LIMIT = 300
const NAME_LIMIT = 200

const words = (value: AxValue | undefined, limit = NAME_LIMIT) =>
  String(value?.value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit)

const property = (node: AxNode, name: string) =>
  node.properties?.find((p) => p.name === name)?.value.value

function isControl(node: AxNode) {
  if (node.ignored || node.backendDOMNodeId === undefined) return false
  const role = String(node.role?.value)
  if (ROLES.has(role)) return true
  // Anything else a person can reach by keyboard, unless it's all the page.
  return (
    property(node, "focusable") === true &&
    !["RootWebArea", "Iframe", "dialog"].includes(role) &&
    words(node.name) !== ""
  )
}

/** What a node is, in the words a reading lists it by. */
export function described(node: AxNode) {
  const value = words(node.value)
  const said = STATES.filter((state) => {
    const is = property(node, state)
    return is === true || is === "true" || is === "mixed"
  })
  return {
    role: String(node.role?.value),
    name: words(node.name),
    ...(value ? { value } : {}),
    states: said,
  }
}

/** The controls under `nodes`' root, in the order the document has them. */
export function controlsIn(nodes: readonly AxNode[]) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const found: AxNode[] = []
  const seen = new Set<string>()
  const walk = (node: AxNode | undefined) => {
    if (!node || seen.has(node.nodeId)) return
    seen.add(node.nodeId)
    if (isControl(node)) found.push(node)
    // A native select draws its options itself: they are chosen, not clicked.
    if (node.role?.value === "MenuListPopup") return
    for (const id of node.childIds ?? []) walk(byId.get(id))
  }
  for (const node of nodes) if (!node.parentId) walk(node)
  return found
}

/**
 * The controls of a Page as its Agent last read them. A control keeps its
 * number for as long as its element is in the document, and no other
 * control ever gets it.
 */
export class Controls {
  private readonly numbers = new Map<string, number>()
  private listed = new Map<number, Control>()
  private last = 0
  private readonly devtools: DevTools

  constructor(devtools: DevTools) {
    this.devtools = devtools
  }

  get(number: number) {
    return this.listed.get(number)
  }

  /** Read every frame's controls: what is listed, and how many more. */
  async read(frames: readonly Frame[]) {
    const all: Control[] = []
    for (const frame of frames)
      try {
        const { nodes } = await this.devtools.send<{ nodes: AxNode[] }>(
          "Accessibility.getFullAXTree",
          { frameId: frame.id },
          frame.session
        )
        for (const node of controlsIn(nodes)) {
          const at = node.backendDOMNodeId!
          const key = `${frame.session ?? ""}/${at}`
          const number = this.numbers.get(key) ?? ++this.last
          this.numbers.set(key, number)
          all.push({
            number,
            ...described(node),
            site: frame.site,
            frame,
            node: at,
          })
        }
      } catch (failed) {
        // A frame can go while it is read; the Page itself can't.
        if (!frame.parent) throw failed
      }
    const kept = all.slice(0, LIMIT)
    this.listed = new Map(kept.map((control) => [control.number, control]))
    return {
      controls: kept.map(({ frame: _, node: __, ...control }) => control),
      moreControls: all.length - kept.length,
    }
  }

  /** The Page is another document: no number means anything on it. */
  forget() {
    this.numbers.clear()
    this.listed.clear()
  }
}
