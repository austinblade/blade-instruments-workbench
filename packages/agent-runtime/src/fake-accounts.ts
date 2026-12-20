import { FAKE_DEVICE_CODE, FAKE_PROVIDERS } from "./fake-providers.ts"
import type {
  RuntimeModelProvider,
  SignInAttempt,
  SignInMethod,
  SignInRequest,
  SignInStep,
} from "./port.ts"

/*
 * The Fake Runtime's Accounts: its Model Providers, the Credentials it
 * keeps (in memory, as a real one keeps them in the State Dir), and its
 * Sign-ins, scripted in the workbench's words:
 *
 *   API key       signs in with any key that isn't blank
 *   browser       opens a page, and signs in when a code is pasted back
 *   device code   shows "WDJB-MJHT", and signs in when the person finishes
 *                 on the provider's site: `finishOnProvidersSite()`, or by
 *                 itself after `finishSignInAfter` milliseconds
 */

export type FakeAccountsOptions = {
  /** Model Providers signed in to from the start, by API key, by id. */
  signedIn?: string[]
  /**
   * Milliseconds after which a browser or device code Sign-in finishes by
   * itself, as if the person had finished on the provider's site. Never, by
   * default.
   */
  finishSignInAfter?: number
}

type Kept = { method: SignInMethod; credential: string }

export class FakeAccounts {
  private readonly credentials = new Map<string, Kept>()
  private readonly waiting = new Set<() => void>()
  private readonly options: FakeAccountsOptions
  private readonly changed: () => void

  /** `changed` hears each time an Account comes or goes. */
  constructor(options: FakeAccountsOptions, changed: () => void) {
    this.options = options
    this.changed = changed
    for (const id of options.signedIn ?? [])
      this.credentials.set(this.find(id).id, {
        method: "api_key",
        credential: "fake-key",
      })
  }

  /** The ids of the Model Providers signed in to. */
  get signedIn() {
    return [...this.credentials.keys()]
  }

  /** Every browser or device code Sign-in waiting on the person finishes. */
  finishOnProvidersSite() {
    for (const finish of [...this.waiting]) finish()
  }

  providers(): RuntimeModelProvider[] {
    return FAKE_PROVIDERS.map((p) => ({
      id: p.id,
      name: p.name,
      methods: p.methods,
      popular: p.popular,
      signedIn: this.credentials.get(p.id)?.method ?? null,
    }))
  }

  signIn(
    providerId: string,
    request: SignInRequest,
    step: (step: SignInStep) => void
  ): SignInAttempt {
    const provider = this.find(providerId)
    if (!provider.methods.includes(request.method))
      throw new Error(`${provider.name} can't be signed in to that way`)
    let settle!: (outcome: "signed_in" | "cancelled") => void
    let fail!: (error: Error) => void
    const finished = new Promise<"signed_in" | "cancelled">((ok, no) => {
      settle = ok
      fail = no
    })
    let over = false
    const end = (outcome: "signed_in" | "cancelled", credential = "") => {
      if (over) return
      over = true
      this.waiting.delete(finishOnSite)
      clearTimeout(timer)
      if (outcome === "signed_in") {
        this.credentials.set(provider.id, {
          method: request.method,
          credential,
        })
        this.changed()
      }
      settle(outcome)
    }
    const finishOnSite = () => end("signed_in", `fake-token-${provider.id}`)
    const after = this.options.finishSignInAfter
    const timer =
      request.method !== "api_key" && after !== undefined
        ? setTimeout(finishOnSite, after)
        : undefined

    // The steps arrive after the attempt is in the caller's hands.
    queueMicrotask(() => {
      if (request.method === "api_key") {
        if (request.key.trim()) end("signed_in", request.key)
        else fail(new Error("That API key is blank"))
        over = true
        return
      }
      this.waiting.add(finishOnSite)
      step(
        request.method === "browser"
          ? {
              kind: "open_page",
              url: `https://sign-in.example.com/${provider.id}`,
              pasteCode: true,
            }
          : {
              kind: "enter_code",
              code: FAKE_DEVICE_CODE,
              url: "https://github.com/login/device",
              site: "GitHub",
            }
      )
    })

    return {
      answer: (code) => {
        if (over || request.method !== "browser") return
        if (code.trim()) end("signed_in", `fake-token-${code}`)
        else step({ kind: "progress", text: "That code is blank. Try again." })
      },
      cancel: () => end("cancelled"),
      finished,
    }
  }

  signOut(providerId: string) {
    if (this.credentials.delete(this.find(providerId).id)) this.changed()
  }

  private find(id: string) {
    const provider = FAKE_PROVIDERS.find((p) => p.id === id)
    if (!provider) throw new Error(`No Model Provider ${id}`)
    return provider
  }
}
