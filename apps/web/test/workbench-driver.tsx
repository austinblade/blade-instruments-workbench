import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import type { HostClient } from "@workbench/host-client"
// `pure`: vitest-cucumber runs each step as a test, and the main entry
// unmounts between tests. A Scenario's Workbench lives until `stop`.
import { render, type RenderResult } from "vitest-browser-react/pure"
import { userEvent } from "vitest/browser"

import { HostProvider } from "@/modules/connection"
import { Route as AppRoute } from "@/routes/_app"
import { Route as IndexRoute } from "@/routes/_app/index"
import { Route as SessionRoute } from "@/routes/_app/sessions.$id"

/*
 * The Workbench as a `@web` Scenario uses it (adr/0006): its own layout and
 * Documents, on a router of their paths kept in memory, as a Client of the
 * Host it is given. It finds things as a person tells them apart: by role
 * and name, and by the `data-` attributes the Workbench sets on what is
 * told by sight; never by class or markup.
 */

function createApp(path: string) {
  const root = createRootRoute()
  const layout = createRoute({
    getParentRoute: () => root,
    id: "_app",
    component: AppRoute.options.component,
  })
  const routeTree = root.addChildren([
    layout.addChildren([
      createRoute({
        getParentRoute: () => layout,
        path: "/",
        component: IndexRoute.options.component,
      }),
      createRoute({
        getParentRoute: () => layout,
        path: "/sessions/$id",
        component: SessionRoute.options.component,
      }),
    ]),
  ])
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
}

export class WorkbenchDriver {
  private screen: RenderResult | undefined

  /** The Workbench, opened at `path`, as a Client of `client`'s Host. */
  async start(client: HostClient, path = "/") {
    const router = createApp(path)
    this.screen = await render(
      <HostProvider client={client}>
        <RouterProvider router={router} />
      </HostProvider>
    )
  }

  async stop() {
    await this.screen?.unmount()
    this.screen = undefined
  }

  // ---- The Document ---------------------------------------------------------

  /** The open Session's Document, once it has caught up. */
  private session() {
    return document.querySelector<HTMLElement>(
      "[data-document=session][data-status]"
    )
  }

  /** Whether a Session is open and has caught up with its Host. */
  get sessionOpen() {
    return this.session() !== null
  }

  /** The open Session's Status as the Document shows it. */
  get status() {
    return this.session()?.dataset.status
  }

  /** What the Agent has written in the conversation, Message by Message. */
  get agentText() {
    return [
      ...(this.session()?.querySelectorAll("[data-item=message]") ?? []),
    ].map((message) => message.textContent ?? "")
  }

  /** Write a Prompt and send it, as a person does. */
  async prompt(text: string) {
    const field = this.screen!.getByRole("textbox", { name: "Prompt" })
    await userEvent.fill(field, text)
    await userEvent.click(this.screen!.getByRole("button", { name: /^Send/ }))
  }

  // ---- The Rail -------------------------------------------------------------

  /** The names of the Sessions the Rail lists under the Project `name`. */
  sessionsUnder(name: string) {
    const project = document.querySelector(
      `[data-rail] [data-project-name="${CSS.escape(name)}"]`
    )
    return [...(project?.querySelectorAll("[data-session-name]") ?? [])].map(
      (row) => row.getAttribute("data-session-name")
    )
  }
}
