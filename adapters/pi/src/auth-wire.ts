import type {
  RuntimeModel,
  RuntimeModelProvider,
  SignInRequest,
  SignInStep,
} from "@workbench/agent-runtime"

// One operation per child: apart from its opening request, only paste answers
// go to stdin. EOF is cancellation, as for every Process Runner child.
export type AuthRequest =
  | { type: "providers" }
  | { type: "models" }
  | { type: "logout"; provider: string }
  | { type: "login"; provider: string; request: SignInRequest }

export type AuthInput =
  AuthRequest | { type: "answer"; id: number; value: string }
export type AuthSuccess = {
  type: "success"
  providers?: RuntimeModelProvider[]
  models?: RuntimeModel[]
}
export type AuthOutput =
  | AuthSuccess
  | { type: "failure" }
  | { type: "step"; step: SignInStep }
  | { type: "manual"; id: number | null }

export const authFrame = (message: AuthInput | AuthOutput) =>
  `${JSON.stringify(message)}\n`

/** Both pipes are LF-framed, even when Unicode or JSON spans byte chunks. */
export function authLines() {
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let pending = ""
  return (bytes: Uint8Array): string[] => {
    pending += decoder.decode(bytes, { stream: true })
    if (pending.length > 1024 * 1024)
      throw new Error("Invalid sign-in protocol.")
    const lines = pending.split("\n")
    pending = lines.pop() ?? ""
    return lines
  }
}
