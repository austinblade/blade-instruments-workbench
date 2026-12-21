import {
  ClientOnly,
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router"
import type { ReactNode } from "react"

import { THEME_BOOT_SCRIPT } from "@/modules/settings"
import styles from "@/styles/app.css?url"

// The root renders *into* the prerendered shell (adr/0002), so it must not
// depend on the location: the Workbench's frame lives in the pathless
// routes/_app.tsx. And its outlet is ClientOnly: with cached chunks the
// router renders matched routes before hydrating, into the shell's empty
// Suspense, which is React #418 on every warm reload.
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Workbench" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "data:," },
    ],
  }),
  shellComponent: Shell,
  component: () => (
    <ClientOnly fallback={null}>
      <Outlet />
    </ClientOnly>
  ),
})

function Shell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
