import type { SignIn, SignInMethod, SignInStep } from "@workbench/host-api"

/**
 * One Sign-in, step by step, as the Client that started it follows it. It
 * moves on until it ends (signed in, failed or cancelled), and then never
 * again. It knows the Credential it was started with only to keep it out of
 * everything it says: a provider's error may quote the key it refused.
 */
export class SignInState {
  private state: SignIn
  private readonly credential: string | undefined

  constructor(
    id: string,
    provider: string,
    method: SignInMethod,
    credential?: string
  ) {
    this.state = { id, provider, method, step: { kind: "starting" } }
    this.credential = credential?.trim() || undefined
  }

  get current(): SignIn {
    return this.state
  }

  get ended() {
    const { kind } = this.state.step
    return kind === "signed_in" || kind === "failed" || kind === "cancelled"
  }

  /** The Sign-in at `step`; undefined if it had already ended. */
  moveTo(step: SignInStep): SignIn | undefined {
    if (this.ended) return undefined
    this.state = { ...this.state, step: this.redacted(step) }
    return this.state
  }

  private redacted(step: SignInStep): SignInStep {
    switch (step.kind) {
      case "progress":
        return { kind: "progress", text: this.redact(step.text) }
      case "failed":
        return { kind: "failed", error: this.redact(step.error) }
      default:
        return step
    }
  }

  private redact(text: string) {
    return this.credential ? text.split(this.credential).join("•••") : text
  }
}
