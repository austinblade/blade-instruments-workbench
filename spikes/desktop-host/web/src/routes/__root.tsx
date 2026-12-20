import { ClientOnly, HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router"

// In SPA mode the root renders into the prerendered shell (at spa.maskPath, "/"),
// so it must not depend on the location: the app frame lives in routes/_app.tsx.
// And the outlet is ClientOnly: the shell's outlet is an empty Suspense, but on
// a load with cached chunks the router resolves the matched routes' lazy chunks
// before hydrating and renders content there — React #418 on every warm reload.
// The shell has nothing to hydrate below the root anyway.
export const Route = createRootRoute({
  head: () => ({
    meta: [{ charSet: "utf-8" }, { title: "spike: desktop-host" }],
    links: [{ rel: "icon", href: "data:," }],
  }),
  shellComponent: Shell,
  component: () => (
    <ClientOnly fallback={null}>
      <Outlet />
    </ClientOnly>
  ),
})

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body style={{ fontFamily: "system-ui", margin: 24 }}>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
