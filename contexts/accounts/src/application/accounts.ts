import type {
  RuntimeModelProvider,
  SignInRequest,
  SignInStep as RuntimeStep,
} from "@workbench/agent-runtime"
import type {
  ModelProvider,
  SignIn,
  SignInStep,
  SignInUsing,
} from "@workbench/host-api"

import { SignInState } from "../domain/index.ts"
import type { ModelProviders } from "./ports/index.ts"

export type AccountsOptions = {
  providers: ModelProviders
}

/** The Client that started a Sign-in: it hears each step. */
export type SignInFollower = (signIn: SignIn) => void

export class UnknownSignIn extends Error {
  constructor(id: string) {
    super(`There is no Sign-in ${id} under way`)
  }
}

/**
 * A Model Provider in the Host API's words, field by field, so nothing the
 * Agent Runtime adds to its own can cross over unread.
 */
const toModelProvider = (p: RuntimeModelProvider): ModelProvider => ({
  id: p.id,
  name: p.name,
  methods: [...p.methods],
  popular: p.popular,
  account: p.signedIn ? { method: p.signedIn } : null,
  ...(p.missingApp ? { missingApp: p.missingApp } : {}),
  ...(p.keyName ? { keyName: p.keyName } : {}),
})

const toStep = (step: RuntimeStep): SignInStep => {
  switch (step.kind) {
    case "open_page":
      return { kind: "open_page", url: step.url, pasteCode: step.pasteCode }
    case "enter_code":
      return {
        kind: "enter_code",
        code: step.code,
        url: step.url,
        site: step.site,
      }
    case "progress":
      return { kind: "progress", text: step.text }
  }
}

const toRequest = (using: SignInUsing): SignInRequest =>
  using.method === "api_key"
    ? { method: "api_key", key: using.key }
    : { method: using.method }

/**
 * The accounts context's use cases: list the Model Providers and which the
 * Host is signed in to, sign in by a Method and follow its steps, answer or
 * cancel it, and sign out. Whoever watches hears the list again whenever an
 * Account comes or goes.
 */
export function createAccounts({ providers }: AccountsOptions) {
  const watchers = new Set<(providers: ModelProvider[]) => void>()
  const underWay = new Map<
    string,
    { answer(code: string): void; cancel(): void }
  >()
  let ids = 0

  const list = async () => (await providers.providers()).map(toModelProvider)
  const changed = async () => {
    const now = await list()
    for (const watch of watchers) watch(now)
  }

  return {
    list,

    /** Hear the list again whenever an Account comes or goes. */
    watch(listener: (providers: ModelProvider[]) => void) {
      watchers.add(listener)
      return () => void watchers.delete(listener)
    },

    /**
     * Start signing in to `provider`. `follow` hears each step after the
     * first, which this returns. Once it is signed in, watchers hear the
     * new list before `follow` hears that it ended.
     */
    signIn(provider: string, using: SignInUsing, follow: SignInFollower) {
      const id = `sign-in-${++ids}`
      const state = new SignInState(
        id,
        provider,
        using.method,
        using.method === "api_key" ? using.key : undefined
      )
      const move = (step: SignInStep) => {
        const moved = state.moveTo(step)
        if (moved) follow(moved)
      }
      const attempt = providers.signIn(provider, toRequest(using), (step) =>
        move(toStep(step))
      )
      underWay.set(id, attempt)
      void attempt.finished
        .then(
          async (outcome) => {
            if (outcome === "signed_in") await changed()
            move({ kind: outcome })
          },
          (error: Error) => move({ kind: "failed", error: error.message })
        )
        .finally(() => underWay.delete(id))
      return state.current
    },

    /** A code the person pasted back, for the Sign-in `id`. */
    answer(id: string, code: string) {
      find(id).answer(code)
    },

    cancel(id: string) {
      find(id).cancel()
    },

    async signOut(provider: string) {
      await providers.signOut(provider)
      await changed()
    },
  }

  function find(id: string) {
    const attempt = underWay.get(id)
    if (!attempt) throw new UnknownSignIn(id)
    return attempt
  }
}

export type Accounts = ReturnType<typeof createAccounts>
