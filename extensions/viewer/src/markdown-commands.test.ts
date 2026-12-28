import { EditorState, TextSelection, type Command } from "prosemirror-state"
import { expect, it } from "vitest"

import { formats, linkTo, listKeys, setHeading } from "./markdown-commands.ts"
import { readMarkdown } from "./markdown-source.ts"
import { tableKeys } from "./markdown-table-commands.ts"

/** Open `source` with `from` to the end of `to` selected. */
function open(source: string, from: string, to = from) {
  const markdown = readMarkdown(source)
  const find = (text: string) => {
    let at = -1
    markdown.doc.descendants((node, pos) => {
      const index = node.isText ? node.text!.indexOf(text) : -1
      if (index >= 0 && at < 0) at = pos + index
    })
    expect(at).toBeGreaterThan(-1)
    return at
  }
  let state = EditorState.create({ doc: markdown.doc })
  state = state.apply(
    state.tr.setSelection(
      TextSelection.create(state.doc, find(from), find(to) + to.length)
    )
  )
  const editor = {
    run(command: Command) {
      expect(command(state, (tr) => (state = state.apply(tr)))).toBe(true)
      return editor
    },
    type(text: string) {
      state = state.apply(state.tr.insertText(text))
      return editor
    },
    end() {
      const { $to } = state.selection
      const at = TextSelection.create(state.doc, $to.pos)
      state = state.apply(state.tr.setSelection(at))
      return editor
    },
    can: (command: Command) => command(state),
    get text() {
      return markdown.write(state.doc)
    },
  }
  return editor
}

it("ticks one task and leaves the list as it was written", () => {
  const source = "Do:\n* [x] Build\n* [ ] Ship\n  1. [ ] Tag **it**\n"
  const { doc, write } = readMarkdown(source)
  const checked: unknown[] = []
  let ship = -1
  doc.descendants((node, pos) => {
    if (node.type.name !== "list_item") return
    checked.push(node.attrs.checked)
    if (node.firstChild?.textContent === "Ship") ship = pos
  })
  expect(checked).toEqual([true, false, false])
  const state = EditorState.create({ doc })
  const { doc: ticked } = state.tr.setNodeAttribute(ship, "checked", true)
  expect(write(ticked)).toBe(source.replace("[ ] Ship", "[x] Ship"))
})

it("reads only a list item's own marker as a task", () => {
  const source = "- \\[ ] escaped\n- [x](./a.md) link\n- [ ]\n"
  const states: unknown[] = []
  readMarkdown(source).doc.descendants((node) => {
    if (node.type.name === "list_item") states.push(node.attrs.checked)
  })
  expect(states).toEqual([null, null, false])
})

it("makes a list of several lines, and lines of it again", () => {
  const editor = open("One\n\nTwo\n\nThree\n", "One", "Two")
  editor.run(formats.taskList.run)
  expect(editor.text).toBe("- [ ] One\n- [ ] Two\n\nThree\n")
  editor.run(formats.numberedList.run)
  expect(editor.text).toBe("1. One\n2. Two\n\nThree\n")
  editor.run(formats.bulletedList.run).run(formats.bulletedList.run)
  expect(editor.text).toBe("One\n\nTwo\n\nThree\n")
})

it("keeps a line apart from what it would run into", () => {
  const list = open("Intro:\n- One\n", "One").run(formats.bulletedList.run)
  expect(list.text).toBe("Intro:\n\nOne\n")
  const heading = open("# Title\nText\n", "Title").run(setHeading(0))
  expect(heading.text).toBe("Title\n\nText\n")
  const same = open("Intro:\n- One\n", "Intro").type("First")
  expect(same.text).toBe("First:\n- One\n")
})

it("keeps a paragraph's lines as code, and back", () => {
  const editor = open("One\nTwo  \nThree\n", "One", "Three")
  editor.run(formats.codeBlock.run)
  expect(editor.text).toBe("```\nOne\nTwo\nThree\n```\n")
  editor.run(formats.codeBlock.run)
  expect(editor.text).toBe("One\nTwo\nThree\n")
})

it("takes a list out of a quote whole", () => {
  const editor = open("> - One\n> - Two\n", "Two").run(formats.quote.run)
  expect(editor.text).toBe("- One\n- Two\n")
})

it("removes the whole of a link from anywhere in it", () => {
  const editor = open("See [the *next* plan](./plan.md) now\n", "next").end()
  expect(editor.run(formats.link.run).text).toBe("See the *next* plan now\n")
})

it("writes a linked address that has a space", () => {
  const editor = open("Plan\n", "Plan").run(linkTo("./my plan.md"))
  expect(editor.text).toBe("[Plan](./my%20plan.md)\n")
})

it("starts the next task undone on Enter", () => {
  const editor = open("- [x] Build\n", "Build").end().run(listKeys.Enter!)
  expect(editor.type("Ship").text).toBe("- [x] Build\n- [ ] Ship\n")
})

it("fills in a new table, a row at a time", () => {
  const editor = open("Costs\n\nEnd\n", "Costs").run(formats.table.run)
  editor.type("Item").run(tableKeys.Tab!).type("Price").run(tableKeys.Enter!)
  editor.type("9").run(tableKeys.Enter!).run(tableKeys.Enter!).type("12")
  expect(editor.text).toBe(
    [
      "Costs",
      "",
      "| Item | Price | Column 3 |",
      "| --- | --- | --- |",
      "|  | 9 |  |",
      "|  |  |  |",
      "|  | 12 |  |",
      "",
      "End",
      "",
    ].join("\n")
  )
  expect(editor.can(formats.table.run)).toBe(false)
})

it("leaves the line after a new table out until it is written on", () => {
  const editor = open("Costs", "Costs").run(formats.table.run)
  expect(editor.text.endsWith("|  |  |  |")).toBe(true)
})

it("offers nothing on Markdown the Preview can't draw", () => {
  const editor = open("<details>More</details>\n", "More")
  for (const { run } of Object.values(formats))
    expect(editor.can(run)).toBe(false)
})
