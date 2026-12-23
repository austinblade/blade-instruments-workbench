import { LockIcon } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { useProviders } from "@/modules/connection"

import { useOpenSettings } from "./settings"

/**
 * Every Document, until the Host is signed in to a Model Provider: then the
 * Document itself. Nothing at all until the Host has said, so neither
 * flashes by.
 */
export function SetUpGate({ children }: { children: ReactNode }) {
  const providers = useProviders()
  if (!providers) return null
  if (!providers.some((provider) => provider.account)) return <SetUpPage />
  return children
}

/** The Set up page (apps/web/CONTEXT.md): the way into Settings. */
function SetUpPage() {
  const openSettings = useOpenSettings()
  return (
    <section
      aria-labelledby="set-up-title"
      data-document="set-up"
      className="flex h-full items-center justify-center overflow-y-auto p-6"
    >
      <div className="flex max-w-lede flex-col items-center gap-6 text-center">
        <h1 id="set-up-title" className="text-heading font-medium text-balance">
          Set up your model providers to get started
        </h1>
        <Button onClick={() => openSettings("accounts")}>Open Settings</Button>
        <p className="text-small text-muted-foreground">
          <LockIcon
            aria-hidden
            className="mr-2 inline size-4 align-text-bottom"
          />
          Your credentials stay on this Host. Change them any time.
        </p>
      </div>
    </section>
  )
}
