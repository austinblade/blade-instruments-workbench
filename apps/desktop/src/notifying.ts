import { HostClient, webSocketTransport } from "@workbench/host-client"
import { app, BrowserWindow, Notification } from "electron"

import { Attention } from "./attention.ts"

/** Where Desktop's window shows the Workbench, and how it reaches its Host. */
export type Watched = {
  window: BrowserWindow
  /** The Host's origin: the Workbench's pages are under it. */
  origin: string
  /** The Host API's address, paired. */
  api: string
}

/**
 * Desktop as a Client of its Host, for the person's attention: it notifies
 * when a Session's Agent asks a Question or its Run finishes, unless one of
 * its windows is in front, and counts the Sessions waiting on the person
 * on the Dock. A notification, clicked, brings the window forward on its
 * Session. Ready once it has heard how the Sessions stand.
 */
export async function watchForAttention({ window, origin, api }: Watched) {
  const client = new HostClient(webSocketTransport(api))
  const attention = new Attention()
  const hear = () => {
    const { notices, waiting } = attention.hear(client.sessions)
    app.setBadgeCount(waiting)
    if (BrowserWindow.getFocusedWindow()) return
    for (const { sessionId, title, body } of notices) {
      const notification = new Notification({ title, body })
      notification.on("click", () => {
        window.show()
        window.focus()
        void window.loadURL(`${origin}/sessions/${sessionId}`)
      })
      notification.show()
    }
  }
  client.subscribe(hear)
  await client.listSessions()
  hear()
  return client
}
