import { expect, test } from "vitest"

import { controlsIn, described, type AxNode } from "./controls.ts"

const node = (nodeId: string, role: string, more: Partial<AxNode> = {}) => ({
  nodeId,
  ignored: false,
  role: { value: role },
  backendDOMNodeId: Number(nodeId),
  ...more,
})

test("controls come in the document's order, not the protocol's", () => {
  const nodes: AxNode[] = [
    node("1", "RootWebArea", { childIds: ["2", "3"] }),
    node("2", "form", { parentId: "1", childIds: ["4"] }),
    node("3", "button", { parentId: "1", name: { value: "Last" } }),
    node("4", "textbox", { parentId: "2", name: { value: "First" } }),
  ]
  expect(controlsIn(nodes).map((n) => n.name?.value)).toEqual(["First", "Last"])
})

test("a native select's options aren't controls of their own", () => {
  const nodes: AxNode[] = [
    node("1", "combobox", { childIds: ["2"] }),
    node("2", "MenuListPopup", { parentId: "1", childIds: ["3"] }),
    node("3", "option", { parentId: "2" }),
  ]
  expect(controlsIn(nodes)).toHaveLength(1)
})

test("a control says its value and what is true of it", () => {
  expect(
    described(
      node("1", "checkbox", {
        name: { value: "  Keep\n me " },
        properties: [
          { name: "checked", value: { value: "true" } },
          { name: "disabled", value: { value: false } },
        ],
      })
    )
  ).toEqual({ role: "checkbox", name: "Keep me", states: ["checked"] })
})
