import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { clickIn, pagesIn, runIn } from "../pages.ts"
import { world } from "../world.ts"

/*
 * Steps for Use the browser, at the `@desktop` Seam: real Pages in real
 * Electron, on a site of the World's own (site.ts). The Agent's Tool Calls
 * go through the Host and back to Desktop, as a real Agent's do.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 10_000 })

const PROJECT = "~/dev/tally"
/** The site's pages, by title. */
const PATHS: Record<string, string> = {
  "New entry": "/new",
  "All entries": "/all",
  Framed: "/framed",
  Hostile: "/hostile",
}

type Result = Awaited<ReturnType<ReturnType<typeof world>["agent"]["callTool"]>>
let result: Result
/** The number of each control in the Agent's last reading, by name. */
let controls: Map<string, number>

async function use(name: string, input: Record<string, unknown> = {}) {
  const w = world()
  result = await w.agent.callTool(w.sessionId!, `browser_${name}`, input)
  if (result.isError) return
  controls = new Map(
    [...result.text.matchAll(/^\[(\d+)\] \w+ "([^"]*)"/gm)].map((line) => [
      line[2]!,
      Number(line[1]),
    ])
  )
}

async function used(name: string, input: Record<string, unknown> = {}) {
  await use(name, input)
  expect(result.isError, result.text).toBeFalsy()
}

const shown = async () =>
  (await pagesIn(world().app)).find((page) => page.shown)?.title

/** A Session called `name`, open in Desktop's window. */
async function sessionOpen(name = "Check the form") {
  const w = world()
  await w.promptSession(PROJECT, name, ["Done."])
  await w.workbench.openNamed("tally", name)
  w.sessions.set(name, w.sessionId!)
}

async function desktopOpen() {
  const w = world()
  await w.openDesktop()
  await w.workbench.shown()
}

/** The Session's Page is the site's page titled `title`, on screen. */
async function onPage(title: string) {
  await used("navigate", { to: await world().site.at(PATHS[title]!) })
  await poll(shown).toBe(title)
}

const act = (action: string, control: string, more = {}) =>
  use("act", { action, control: controls.get(control), ...more })

const inPage = <T>(script: string) => runIn<T>(world().app, "New entry", script)

const myself: Steps = (step) => {
  step("a Session with the Browser open", async () => {
    await desktopOpen()
    await sessionOpen()
    await world().workbench.openBrowser()
  })

  step("I enter the address of a page titled {string}", async (t: string) => {
    const w = world()
    await w.workbench.enterAddress(await w.site.at(PATHS[t]!))
  })

  step("the Browser shows {string}", async (title: string) => {
    await poll(shown).toBe(title)
    const page = (await pagesIn(world().app)).find((p) => p.shown)!
    expect(page.bounds.width).toBeGreaterThan(200)
    expect(page.bounds.height).toBeGreaterThan(200)
  })

  step(
    "a Session {string} whose page is {string}",
    async (name: string, title: string) => {
      if (!world().sessions.size) await desktopOpen()
      await sessionOpen(name)
      await onPage(title)
    }
  )

  step("I open the Session {string}", (name: string) =>
    world().workbench.openNamed("tally", name)
  )

  step("a Session whose page is {string}", async (title: string) => {
    await desktopOpen()
    await sessionOpen()
    await onPage(title)
  })

  step("I quit Desktop and open it again on that Session", async () => {
    const w = world()
    await w.quitDesktop()
    await desktopOpen()
    await w.workbench.openNamed("tally", "Check the form")
    await w.workbench.openBrowser()
  })
}

const agent: Steps = (step) => {
  step(
    "its Agent navigates to {string} and reads the page",
    async (title: string) => {
      await used("navigate", { to: await world().site.at(PATHS[title]!) })
      await used("read", { screenshot: false })
    }
  )

  step("the Agent gets its title, address, text and console errors", () => {
    expect(result.text).toContain(`New entry — ${world().site.origin}/new`)
    expect(result.text).toContain("Entries")
    expect(result.text).toContain("[error] the form complains")
  })

  step(
    "the Agent gets a numbered list with the button {string}",
    (name: string) => {
      expect(result.text).toMatch(
        new RegExp(`^\\[\\d+\\] button "${name}"$`, "m")
      )
    }
  )

  step("I am looking at another Session", async () => {
    const w = world()
    const { sessionId } = w
    await sessionOpen("Another")
    w.sessionId = sessionId
    await poll(shown).toBeUndefined()
  })

  step(
    "its Agent types {string} into {string} and clicks {string}",
    async (text: string, field: string, button: string) => {
      await used("read")
      await act("type", field, { text })
      expect(result.isError, result.text).toBeFalsy()
      await act("select", "Size", { option: "Large" })
      expect(result.isError, result.text).toBeFalsy()
      await act("click", button)
      expect(result.isError, result.text).toBeFalsy()
    }
  )

  step("the page has the entry {string}", async (name: string) => {
    expect(await inPage<string>("list.innerText")).toBe(
      `Entry added: ${name} Large`
    )
  })

  step("I am still looking at the other Session", async () => {
    expect(await world().workbench.openSessionName()).toBe("Another")
    expect(await shown()).toBeUndefined()
  })
}

const acting: Steps = (step) => {
  step(
    "a Session whose Agent has read the page {string}",
    async (t: string) => {
      await desktopOpen()
      await sessionOpen()
      await onPage(t)
      await used("read")
    }
  )

  step("the Agent clicks {string}", (name: string) => act("click", name))

  step("the Agent gets the page with {string}", (text: string) => {
    expect(result.isError, result.text).toBeFalsy()
    expect(result.text).toContain(text)
  })

  step(
    "{string} is replaced by {string} in the same place",
    async (_old: string, name: string) => {
      await inPage(`{
        slot.innerHTML = "<button>${name}</button>"
        slot.firstChild.onclick = () => window.deleted++
        void 0
      }`)
    }
  )

  step(
    "{string} asks {string} first",
    async (_name: string, question: string) => {
      await inPage(`void (add.onclick = () => confirm("${question}"))`)
    }
  )

  step("no dialog opened in front of me", async () => {
    expect(await world().boxesShown()).toBe(0)
  })

  step("the tool call fails saying to read the page again", () => {
    expect(result.isError).toBe(true)
    expect(result.text).toContain("Read the page again")
  })

  step("{string} was not clicked", async (_name: string) => {
    expect(await inPage("window.deleted")).toBe(0)
  })

  step("a dialog covers {string}", async (_name: string) => {
    await inPage(
      `void document.body.insertAdjacentHTML("beforeend", "<div id=cover></div>")`
    )
  })

  step("the tool call fails saying something covers it", async () => {
    expect(result.isError).toBe(true)
    expect(result.text).toContain("something covering it")
    expect(await inPage("list.children.length")).toBe(0)
  })
}

const kept: Steps = (step) => {
  step("its Agent navigates to {string}", (to: string) =>
    use("navigate", { to })
  )

  step("its Agent navigates to the Host's own address", async () => {
    const { origin } = (await world().runningHost())!
    // By another of its names, as a page that means harm would.
    await use("navigate", { to: origin.replace("127.0.0.1", "localhost") })
  })

  step("the tool call fails and the page stays as it was", async () => {
    expect(result.isError).toBe(true)
    expect(await shown()).toBe("New entry")
    // Nor can the page reach the Host itself.
    const { origin } = (await world().runningHost())!
    expect(
      await inPage(
        `fetch("${origin}/health", { mode: "no-cors" }).then(() => "reached", () => "refused")`
      )
    ).toBe("refused")
  })

  step(
    "a Session whose page asks for the Desktop Bridge and my location",
    async () => {
      await desktopOpen()
      await sessionOpen()
      await onPage("Hostile")
    }
  )

  step("the page gets neither", async () => {
    await poll(() =>
      runIn<object>(world().app, "Hostile", "window.found")
    ).toEqual({
      bridge: "undefined",
      node: "undefinedundefined",
      location: "denied",
    })
  })
}

const picking: Steps = (step) => {
  step("I pick {string} on the page", async (_name: string) => {
    const w = world()
    await w.workbench.pickElement()
    const at = await inPage<{ x: number; y: number }>(
      `(({ x, y, width, height }) => ({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) }))(add.getBoundingClientRect())`
    )
    await poll(() => inPage("typeof window.__workbenchPick")).toBe("function")
    await clickIn(w.app, "New entry", at)
  })

  step(
    "the Composer has the button's HTML and a picture of it attached",
    async () => {
      const { workbench } = world()
      await poll(() => workbench.attached()).toEqual([
        expect.stringContaining("button.primary.html"),
        expect.stringContaining("button.primary.png"),
      ])
      // Picking it isn't clicking it.
      expect(await inPage("list.children.length")).toBe(0)
    }
  )
}

export const browserSteps: Steps = (step) => {
  for (const set of [myself, agent, acting, kept, picking]) set(step)
}
