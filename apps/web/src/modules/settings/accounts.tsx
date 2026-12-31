import type { ModelProvider, SignInMethod } from "@workbench/host-api"
import { useEffect, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useHost, useProviders } from "@/modules/connection"
import { ProviderMark } from "@/modules/conversation/provider-mark"

import { aKey, capitalized, keyOf } from "./key-name"
import { SignInDialog, type SigningIn } from "./sign-in-dialogs"

/*
 * Accounts, in Settings: the Model Providers the Host is signed in to
 * first, then the popular ones, then a way to find the rest by name. Each
 * row offers the Methods its provider takes.
 */

/** How an Account was signed in to, in a few words. */
function signedInBy(provider: ModelProvider, method: SignInMethod) {
  switch (method) {
    case "api_key":
      return `With ${aKey(provider)}`
    case "browser":
      return "Signed in through the browser"
    case "device_code":
      return "Signed in with a device code"
  }
}

/** How a provider is signed in to, in a few words. */
function howTo(provider: ModelProvider) {
  const { methods, missingApp } = provider
  if (missingApp)
    return `Needs ${missingApp}, which isn’t installed on this Host.`
  const key = methods.includes("api_key")
  const account = methods.some((m) => m !== "api_key")
  const paste = `paste ${aKey(provider)}`
  if (key && account) return `Sign in with your account, or ${paste}.`
  if (account) return "Sign in with your account."
  return `${paste[0]!.toUpperCase()}${paste.slice(1)}.`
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
  const [failed, setFailed] = useState<Record<string, string>>({})
  const focusLater = useFocusLater(providers)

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
      error={failed[provider.id]}
      onSignOut={() => {
        setFailed(({ [provider.id]: _, ...rest }) => rest)
        host.signOut(provider.id).then(
          () => focusLater(provider.id, false),
          () =>
            setFailed((all) => ({
              ...all,
              [provider.id]: "Couldn’t sign out. Try again.",
            }))
        )
      }}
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
          onClose={(signedIn) => {
            if (signedIn) focusLater(signingIn.provider.id, true)
            setSigningIn(undefined)
          }}
        />
      )}
    </div>
  )
}

/**
 * Focus a provider's button once its row has moved: into Signed in once it
 * is signed in to, out of it once signed out. Only if focus was lost with
 * the old row, so it never pulls focus from where the person went next.
 */
function useFocusLater(providers: ModelProvider[]) {
  const [wanted, setWanted] = useState<{ id: string; signedIn: boolean }>()
  useEffect(() => {
    if (!wanted) return
    const provider = providers.find((p) => p.id === wanted.id)
    if (Boolean(provider?.account) !== wanted.signedIn) return
    const lost =
      !document.activeElement || document.activeElement === document.body
    const rows = document.querySelectorAll<HTMLElement>(
      `[data-accounts] [data-provider="${wanted.id}"] button`
    )
    const button =
      [...rows].find(
        (b) =>
          (b
            .closest("[data-accounts-group]")
            ?.getAttribute("data-accounts-group") ===
            "signed-in") ===
          wanted.signedIn
      ) ?? document.querySelector<HTMLElement>("[data-accounts] button")
    if (lost) button?.focus()
    setWanted(undefined)
  }, [wanted, providers])
  return (id: string, signedIn: boolean) => setWanted({ id, signedIn })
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
  error,
}: {
  provider: ModelProvider
  onApiKey: () => void
  onSignIn: (method: "browser" | "device_code") => void
  onSignOut: () => void
  error?: string
}) {
  const nameId = `provider-${provider.id}`
  const method = signInMethod(provider)
  return (
    <li
      data-provider={provider.id}
      data-provider-name={provider.name}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule py-3"
    >
      {/* Too narrow for both, the buttons wrap under it. */}
      <div className="flex min-w-48 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <ProviderMark id={provider.id} name={provider.name} />
          <span id={nameId} className="text-small font-medium">
            {provider.name}
          </span>
        </span>
        <span data-provider-says className="text-small text-muted-foreground">
          {provider.account
            ? signedInBy(provider, provider.account.method)
            : howTo(provider)}
        </span>
        {error && (
          <span role="alert" className="text-small text-destructive">
            {error}
          </span>
        )}
      </div>
      {provider.account ? (
        <Button
          variant="outline"
          size="sm"
          aria-describedby={nameId}
          onClick={onSignOut}
        >
          Sign out
        </Button>
      ) : provider.missingApp ? null : (
        <div className="flex gap-2">
          {provider.methods.includes("api_key") && (
            <Button
              variant="outline"
              size="sm"
              aria-describedby={nameId}
              onClick={onApiKey}
            >
              {capitalized(keyOf(provider))}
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
