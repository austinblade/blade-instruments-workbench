import type { ModelProvider, SignInMethod } from "@workbench/host-api"
import { useState, type ReactNode } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useHost, useProviders } from "@/modules/connection"

import { SignInDialog, type SigningIn } from "./sign-in-dialogs"

/*
 * Accounts, in Settings: the Model Providers the Host is signed in to
 * first, then the popular ones, then a way to find the rest by name. Each
 * row offers the Methods its provider takes.
 */

/** How an Account was signed in to, in a few words. */
const SIGNED_IN_BY: Record<SignInMethod, string> = {
  api_key: "With an API key",
  browser: "Signed in through the browser",
  device_code: "Signed in with a device code",
}

/** How a provider is signed in to, in a few words. */
function howTo({ methods }: ModelProvider) {
  const key = methods.includes("api_key")
  const account = methods.some((m) => m !== "api_key")
  if (key && account) return "Sign in with your account, or paste an API key."
  if (account) return "Sign in with your account."
  return "Paste an API key."
}

/** The Method behind a provider's "Sign in" button, if it has one. */
const signInMethod = ({ methods }: ModelProvider) =>
  methods.find((m): m is "browser" | "device_code" => m !== "api_key")

export function AccountsSection() {
  const providers = useProviders() ?? []
  const host = useHost()
  const [signingIn, setSigningIn] = useState<SigningIn>()
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState("")

  const signedIn = providers.filter((p) => p.account)
  const popular = providers.filter((p) => p.popular && !p.account)
  const rest = providers.filter((p) => !p.popular && !p.account)
  const words = query.trim().toLowerCase()
  const found = words
    ? rest.filter((p) => p.name.toLowerCase().includes(words))
    : []

  const row = (provider: ModelProvider) => (
    <ProviderRow
      key={provider.id}
      provider={provider}
      onApiKey={() => setSigningIn({ provider, method: "api_key" })}
      onSignIn={(method) => setSigningIn({ provider, method })}
      onSignOut={() => void host.signOut(provider.id).catch(() => {})}
    />
  )

  return (
    <div data-accounts className="flex flex-col gap-8">
      {signedIn.length > 0 && (
        <Group id="signed-in" title="Signed in">
          {signedIn.map(row)}
        </Group>
      )}
      <Group id="popular" title="Popular">
        {popular.map(row)}
      </Group>
      {finding ? (
        <div className="flex flex-col gap-3">
          <Input
            type="search"
            aria-label="Find a provider"
            placeholder="Find a provider by name"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {words && found.length === 0 && (
            <p className="text-small text-muted-foreground">
              No other provider is called that.
            </p>
          )}
          {found.length > 0 && (
            <Group id="found" title={`Found ${found.length}`}>
              {found.map(row)}
            </Group>
          )}
        </div>
      ) : (
        rest.length > 0 && (
          <Button
            variant="link"
            className="self-start"
            onClick={() => setFinding(true)}
          >
            Find another provider ({rest.length} more)
          </Button>
        )
      )}
      {signingIn && (
        <SignInDialog
          key={`${signingIn.provider.id}-${signingIn.method}`}
          signingIn={signingIn}
          onClose={() => setSigningIn(undefined)}
        />
      )}
    </div>
  )
}

function Group({
  id,
  title,
  children,
}: {
  id: "signed-in" | "popular" | "found"
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`accounts-${id}`} data-accounts-group={id}>
      <h3
        id={`accounts-${id}`}
        className="pb-2 font-pixel text-pixel-label text-muted-foreground uppercase"
      >
        {title}
      </h3>
      <ul className="border-t border-rule">{children}</ul>
    </section>
  )
}

function ProviderRow({
  provider,
  onApiKey,
  onSignIn,
  onSignOut,
}: {
  provider: ModelProvider
  onApiKey: () => void
  onSignIn: (method: "browser" | "device_code") => void
  onSignOut: () => void
}) {
  const nameId = `provider-${provider.id}`
  const method = signInMethod(provider)
  return (
    <li
      data-provider={provider.id}
      data-provider-name={provider.name}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule py-3"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <span id={nameId} className="text-small font-medium">
          {provider.name}
        </span>
        <span className="text-small text-muted-foreground">
          {provider.account
            ? SIGNED_IN_BY[provider.account.method]
            : howTo(provider)}
        </span>
      </div>
      {provider.account ? (
        <>
          <Badge variant="success">Signed in</Badge>
          <Button
            variant="outline"
            size="sm"
            aria-describedby={nameId}
            onClick={onSignOut}
          >
            Sign out
          </Button>
        </>
      ) : (
        <div className="flex gap-2">
          {provider.methods.includes("api_key") && (
            <Button
              variant="outline"
              size="sm"
              aria-describedby={nameId}
              onClick={onApiKey}
            >
              API key
            </Button>
          )}
          {method && (
            <Button
              variant="outline"
              size="sm"
              aria-describedby={nameId}
              onClick={() => onSignIn(method)}
            >
              Sign in
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
