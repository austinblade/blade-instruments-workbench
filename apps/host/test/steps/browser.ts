import type { BrowserAsk, BrowserReading, Question } from "@workbench/host-api"
import { foldEvents } from "@workbench/host-api"
import { expect } from "vitest"

import type { Steps } from "../features.ts"
import { world } from "../world.ts"

/*
 * Steps for Use the browser, at the `@host` Seam: what the Host lets a
 * Session's Agent ask of Desktop's Browser. Desktop is a Client that lends
 * a Browser whose Page a Scenario scripts; the Agent works while it calls
 * a tool, as a real one does.
 */

const poll = <T>(read: () => Promise<T> | T) =>
  expect.poll(read, { timeout: 3000 })

const PROJECT = "~/dev/tally"
const PICTURE = { mimeType: "image/jpeg", data: "AAAA" }

type Result = Awaited<
  ReturnType<ReturnType<typeof world>["runtime"]["invokeTool"]>
>

/** Where the Page is, and the names of its buttons. */
let page: { url: string; buttons: string[] }
/** Everything the Host asked of Desktop's Browser. */
let asks: BrowserAsk[]
let cancelled: boolean
/** The Agent's latest Tool Call, going or done. */
let call: Promise<Result>
let result: Result | undefined

const reading = (): BrowserReading => ({
  url: page.url,
  title: "A page",
  text: "Some text",
  truncated: false,
  console: [],
  controls: page.buttons.map((name, at) => ({
    number: at + 1,
    role: "button",
    name,
    states: [],
    site: new URL(page.url).origin,
  })),
  moreControls: 0,
  notes: [],
})

/** Desktop attaches, and lends its Browser. */
async function lend() {
  const desktop = await world().connect()
  await desktop.lendBrowser(async (_sessionId, ask, signal) => {
    asks.push(ask)
    if (ask.kind === "wait")
      await new Promise<void>((_done, failed) =>
        signal.addEventListener("abort", () => {
          cancelled = true
          failed(new Error("Stopped"))
        })
      )
    const shot = ask.kind === "read" && ask.screenshot
    return { ...reading(), ...(shot ? { screenshot: PICTURE } : {}) }
  })
}

/** A Session whose Agent works until I let it go on. */
async function working() {
  const w = world()
  asks = []
  cancelled = false
  result = undefined
  w.project(PROJECT)
  const mine = await w.mine()
  w.sessionId = await mine.open(PROJECT)
  w.runtime.willReply(["Done."], { pause: "before" })
  await mine.prompt(w.session(), "Check the page")
  await poll(() => w.runtime.waiting).toBe(true)
}

function use(name: string, input: Record<string, unknown> = {}) {
  const w = world()
  result = undefined
  call = w.runtime.invokeTool(w.session(), name, input)
  void call.then((done) => (result = done))
}

/** A Session whose Agent has read its Page, at `url`. */
async function onPage(url: string, ...buttons: string[]) {
  await working()
  await lend()
  page = { url, buttons }
  use("browser_read", { screenshot: false })
  await call
}

const click = (name: string) =>
  use("browser_act", {
    action: "click",
    control: page.buttons.indexOf(name) + 1,
  })

const clicks = () => asks.filter((ask) => ask.kind === "act")

async function question(): Promise<Question> {
  let asked: Question | null = null
  await poll(async () => {
    const events = (await world().eventLog()).map((l) => l.event)
    return (asked = foldEvents(events).question)
  }).not.toBeNull()
  return asked!
}

async function answer(text: string) {
  const w = world()
  const { id } = await question()
  await (await w.mine()).answerQuestion(w.session(), id, text)
}

const allowing: Steps = (step) => {
  step("a Session whose page is {string}", (url: string) =>
    onPage(url, "Add entry", "Comment")
  )

  step(
    "a Session whose Agent asks to act on {string}",
    async (site: string) => {
      await onPage(`https://${site}/issues`, "Comment")
      click("Comment")
      expect((await question()).title).toContain(site)
    }
  )

  step("a Session allowed to act on {string}", async (site: string) => {
    await onPage(`https://${site}/issues`, "Comment")
    click("Comment")
    await answer("Allow for this Session")
    await call
    asks = []
  })

  step("its Agent clicks {string}", click)

  step(
    "its page redirects to {string} and its Agent clicks {string}",
    async (site: string, name: string) => {
      page = { url: `https://${site}/pay`, buttons: [name] }
      // It can only name the button once it has read the page it is on.
      use("browser_read", { screenshot: false })
      await call
      click(name)
    }
  )

  step("I answer {string}", answer)
  step("the click is sent and no Question is asked", async () => {
    expect((await call).isError, (await call).text).toBeUndefined()
    expect(clicks()).toHaveLength(1)
    const log = await world().eventLog()
    expect(log.some((l) => l.event.type === "question_asked")).toBe(false)
  })

  step("the Session asks {string}", async (title: string) => {
    expect((await question()).title).toBe(title)
    expect(clicks()).toHaveLength(0)
  })

  step("the click is sent", async () => {
    expect((await call).isError, (await call).text).toBeUndefined()
    expect(clicks()).toHaveLength(1)
  })

  step("another click on that site doesn't ask", async () => {
    click("Comment")
    await call
    expect(clicks()).toHaveLength(2)
  })

  step("no click is sent", async () => {
    await call
    expect(clicks()).toHaveLength(0)
  })

  step("the tool call fails saying I didn't allow it", async () => {
    expect((await call).isError).toBe(true)
    expect((await call).text).toContain("didn't allow")
  })
}

export const browserSteps: Steps = (step) => {
  allowing(step)

  step("a Session on a Model that sees images, with a page open", async () => {
    const { runtime } = world()
    runtime.offers("anthropic", [{ id: "claude", name: "Claude" }])
    const key = { method: "api_key", key: "sk-test" } as const
    await runtime.signIn("anthropic", key, () => {}).finished
    await onPage("http://localhost:5173/", "Add entry")
  })

  step("its Agent reads the page", async () => {
    use("browser_read")
    await call
  })

  step("the Agent gets a screenshot", async () => {
    expect((await call).images).toEqual([PICTURE])
  })

  step("a Session whose Host has no Desktop attached", working)

  step("its Agent navigates to {string}", (to: string) =>
    use("browser_navigate", { to })
  )

  step("the tool call fails saying the Browser needs Desktop", async () => {
    expect((await call).isError).toBe(true)
    expect((await call).text).toContain("needs Workbench's Desktop app")
  })

  step("a Session whose Agent is waiting for text on its page", async () => {
    await onPage("http://localhost:5173/")
    use("browser_wait", { text: "Saved" })
    await poll(() => asks.at(-1)?.kind).toBe("wait")
  })

  step("Desktop is told to stop waiting", async () => {
    await poll(() => cancelled).toBe(true)
  })

  step("nothing more is sent to the page", async () => {
    await poll(() => result?.isError).toBe(true)
    expect(asks.at(-1)?.kind).toBe("wait")
  })
}
