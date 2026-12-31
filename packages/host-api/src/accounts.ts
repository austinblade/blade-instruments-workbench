import { z } from "zod"

/*
 * Accounts as the Host API says them (contexts/accounts/CONTEXT.md): the
 * Model Providers, which the Host is signed in to, and a Sign-in's steps.
 *
 * No Credential ever crosses back. Nothing here that a Host sends has a
 * field for one, and every object is strict, so a field nobody declared
 * fails the seam rather than riding along. An API key travels Client to
 * Host only, in the sign_in command (protocol.ts).
 */

/** How a Sign-in proves who the person is. */
export const SignInMethod = z.enum(["api_key", "browser", "device_code"])
export type SignInMethod = z.infer<typeof SignInMethod>

/** A Model Provider, and the Account the Host has with it, if any. */
export const ModelProvider = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  /** The Methods it can be signed in by, the most usual first. */
  methods: z.array(SignInMethod).min(1),
  /** Offered before the rest. */
  popular: z.boolean(),
  /** The Account: only how it was signed in to. Null when signed out. */
  account: z.strictObject({ method: SignInMethod }).nullable(),
  /**
   * The app it needs that isn't installed on the Host, by name. It can't
   * be signed in to until it is.
   */
  missingApp: z.string().min(1).optional(),
  /** What it calls the key it takes, if not an API key: Claude Code's is a token. */
  keyName: z.string().min(1).optional(),
})
export type ModelProvider = z.infer<typeof ModelProvider>

/** A page the person may be sent to: only ever http(s). */
const PageUrl = z.url({ protocol: /^https?$/ })

/** Where a Sign-in is: what it asks of the person now, or how it ended. */
export const SignInStep = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("starting") }),
  /** Sign in on this page; if `pasteCode`, it may give a code to paste back. */
  z.strictObject({
    kind: z.literal("open_page"),
    url: PageUrl,
    pasteCode: z.boolean(),
  }),
  /** Enter `code` at `url`, on the site the person knows as `site`. */
  z.strictObject({
    kind: z.literal("enter_code"),
    code: z.string().min(1),
    url: PageUrl,
    site: z.string().min(1),
  }),
  z.strictObject({ kind: z.literal("progress"), text: z.string() }),
  z.strictObject({ kind: z.literal("signed_in") }),
  z.strictObject({ kind: z.literal("failed"), error: z.string() }),
  z.strictObject({ kind: z.literal("cancelled") }),
])
export type SignInStep = z.infer<typeof SignInStep>

/** One Sign-in, as the Client that started it follows it. */
export const SignIn = z.strictObject({
  id: z.string().min(1),
  provider: z.string().min(1),
  method: SignInMethod,
  step: SignInStep,
})
export type SignIn = z.infer<typeof SignIn>

/** Whether a Sign-in has ended, one way or another. */
export const signInEnded = ({ step }: SignIn) =>
  step.kind === "signed_in" ||
  step.kind === "failed" ||
  step.kind === "cancelled"

/**
 * What a Sign-in starts with, in the sign_in command: the only place a
 * Credential crosses the Host API, and only towards the Host.
 */
export const SignInUsing = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("api_key"), key: z.string().min(1) }),
  z.strictObject({ method: z.literal("browser") }),
  z.strictObject({ method: z.literal("device_code") }),
])
export type SignInUsing = z.infer<typeof SignInUsing>
