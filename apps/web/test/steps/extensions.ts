import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

const notes = "docs/notes.md"
const markdown = "## Hello Viewer"
/** The document on screen: one behind another Tab stays mounted, hidden. */
const pane = () =>
  [...document.querySelectorAll<HTMLElement>("[data-viewer]")].find((viewer) =>
    viewer.checkVisibility()
  )

export async function start(path: string, id: string, enabled: boolean) {
  const w = world()
  w.host.extensions.setEnabled(path, id, enabled)
  w.sessionId = w.host.openSession(path)
  await w.workbench.start(w.client, `/sessions/${w.sessionId}`)
  await expect.poll(() => w.workbench.sessionOpen).toBe(true)
}

function open(path: string) {
  world().host.extensions.open(
    world().sessionId!,
    path,
    path.endsWith(".html") ? "<h1>Report</h1>" : markdown
  )
}

export const extensionSteps: Steps = (step) => {
  step(
    "a Session in {string} with the {string} Extension Enabled",
    (path: string, id: string) => start(path, id, true)
  )
  step(
    "a Session in {string} with the {string} Extension disabled",
    (path: string, id: string) => start(path, id, false)
  )
  step(
    "a Session in {string} with {string} open in the Viewer",
    async (path: string, file: string) => {
      await start(path, "viewer", true)
      open(file)
      await expect
        .poll(() => pane()?.getAttribute("data-viewer-doc"))
        .toBe(file)
    }
  )
  step("I open Settings to {string}", async (section: string) => {
    await page.getByRole("button", { name: "Settings", exact: true }).click()
    await page.getByRole("button", { name: section, exact: true }).click()
  })
  step(
    "I see the {string} Extension enabled for {string}",
    async (name: string, path: string) => {
      await expect.element(page.getByRole("switch", { name })).toBeChecked()
      await expect
        .element(page.getByRole("combobox", { name: "Project" }))
        .toHaveValue(path.replace("~", world().host.home))
    }
  )
  step("I toggle the {string} Extension off", (name: string) =>
    page.getByRole("switch", { name }).click()
  )
  step(
    "the {string} Extension is disabled for {string}",
    async (name: string, path: string) => {
      await expect.element(page.getByRole("switch", { name })).not.toBeChecked()
      expect((await world().client.listExtensions(path))[0]?.enabled).toBe(
        false
      )
    }
  )
  step("Settings notes that changes apply to new Sessions", async () => {
    await expect
      .element(page.getByText(/Changes apply to new Sessions/))
      .toBeVisible()
  })
  step("the Agent opens {string} in the Viewer", open)
  step("the Canvas is open on the {string} Tab", async (name: string) => {
    await expect
      .element(page.getByRole("tab", { name, exact: true }))
      .toBeVisible()
    await expect
      .element(page.getByRole("tab", { name, exact: true }))
      .toHaveAttribute("aria-selected", "true")
  })
  step(
    "the Viewer shows rendered markdown for {string}",
    async (path: string) => {
      await expect
        .poll(() => pane()?.getAttribute("data-viewer-doc"))
        .toBe(path)
      await expect
        .element(page.getByRole("heading", { name: "Hello Viewer" }))
        .toBeVisible()
    }
  )
  step("the Viewer sets {string} as a Prose heading", (name: string) => {
    const heading = pane()?.querySelector("[data-viewer-markdown] h2")
    expect(heading?.textContent).toBe(name)
    // Prose is the `.doc` styles on unclassed elements, at document size.
    expect(heading?.getAttribute("class")).toBeNull()
    expect(getComputedStyle(heading!).fontSize).toBe("24px")
  })
  step("I switch the Viewer to {string}", (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  )
  step("the Viewer shows the raw source of {string}", async (path: string) => {
    expect(pane()?.getAttribute("data-viewer-doc")).toBe(path)
    await expect
      .poll(() => pane()?.querySelector(".cm-content")?.textContent)
      .toBe(markdown)
  })
  step(
    "the Viewer renders {string} in a sandboxed frame",
    async (path: string) => {
      await expect
        .poll(
          () =>
            pane()?.querySelector<HTMLIFrameElement>("[data-viewer-frame]")
              ?.dataset.viewerFrame
        )
        .toBe(path)
      const frame = pane()!.querySelector<HTMLIFrameElement>(
        "[data-viewer-frame]"
      )!
      expect(frame.getAttribute("sandbox")).toBe("allow-scripts")
      expect(frame.srcdoc).toContain("<h1>Report</h1>")
      expect(frame.srcdoc).toContain("Content-Security-Policy")
    }
  )
  step(
    "{string} changes on the Host to {string}",
    (path: string, content: string) => {
      world().host.extensions.change(world().sessionId!, path, content)
    }
  )
  step("I replace the rendered heading with {string}", async (next: string) => {
    const heading = page.getByRole("heading", { name: "Hello Viewer" })
    await heading.click()
    const range = document.createRange()
    range.selectNodeContents(heading.element())
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    await userEvent.keyboard(next)
  })
  const source = () => page.getByRole("textbox", { name: "Source editor" })
  step("I replace Source with {string}", (text: string) => source().fill(text))
  step(
    "I replace Source with {string} just as {string} changes on disk to {string}",
    async (draft: string, path: string, disk: string) => {
      await source().fill(draft)
      world().host.extensions.change(world().sessionId!, path, disk)
    }
  )
  step(
    "the Host reads {string} as {string}",
    async (path: string, text: string) => {
      const w = world()
      await expect
        .poll(async () => {
          const result = await w.client.extensionRequest(
            w.sessionId!,
            "viewer",
            "read",
            { path }
          )
          return (result as { content: string }).content
        })
        .toBe(text)
    }
  )
  step(
    "the Source editor shows {string} with line numbers and highlighting",
    async (text: string) => {
      await expect.element(source()).toHaveTextContent(text)
      expect(
        pane()?.querySelector(".cm-lineNumbers .cm-gutterElement:last-child")
          ?.textContent
      ).toBe("1")
      const line = pane()!.querySelector(".cm-line")!
      const plain = getComputedStyle(line)
      const tokens = [...line.querySelectorAll("span[class]")]
      expect(
        tokens.some((token) => {
          const styled = getComputedStyle(token)
          return (
            styled.color !== plain.color ||
            styled.fontWeight !== plain.fontWeight
          )
        })
      ).toBe(true)
    }
  )
  step("the sandboxed Preview contains {string}", async (text: string) => {
    await expect
      .poll(
        () =>
          pane()?.querySelector<HTMLIFrameElement>("[data-viewer-frame]")
            ?.srcdoc
      )
      .toContain(text)
  })
  step(
    "the Viewer keeps {string} and shows a save conflict",
    async (text: string) => {
      await expect
        .element(
          page.getByText("The file changed on disk. Your edits are still here.")
        )
        .toBeVisible()
      await expect.element(source()).toHaveTextContent(text)
    }
  )
  step("the Viewer shows {string}", async (content: string) => {
    expect(pane()?.getAttribute("data-viewer-doc")).toBe(notes)
    await expect.element(page.getByText(content, { exact: true })).toBeVisible()
  })
}
