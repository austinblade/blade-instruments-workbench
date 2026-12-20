import type {
  RpcExtensionUIRequest,
  RpcExtensionUIResponse,
} from "@earendil-works/pi-coding-agent"
import { YES, type Question } from "@workbench/agent-runtime"

/*
 * pi's dialogs (its docs/rpc-extension-ui.md) as Questions, and answers
 * back as pi's responses. A Question's id is the dialog's. pi gives up on a
 * dialog itself when its timeout passes, and drops a response to one it no
 * longer waits on; the rest of what an extension asks of a UI (notify,
 * status, widgets, a title) isn't a Question, and is dropped.
 */

type Dialog = Extract<
  RpcExtensionUIRequest,
  { method: "select" | "confirm" | "input" | "editor" }
>

export class Dialogs {
  /** The dialogs pi may still wait on, by id: how each is answered. */
  private readonly open = new Map<string, Dialog["method"]>()

  /** The Question an extension's request asks, if it is a dialog. */
  asked(request: RpcExtensionUIRequest): Question | undefined {
    const question = questionOf(request)
    if (question && isDialog(request)) this.open.set(request.id, request.method)
    return question
  }

  /** pi's response to the Question `id`'s answer: none means nothing. */
  answer(id: string, answer?: string): RpcExtensionUIResponse | undefined {
    const method = this.open.get(id)
    if (!method) return undefined
    this.open.delete(id)
    const type = "extension_ui_response"
    if (answer === undefined) return { type, id, cancelled: true }
    if (method === "confirm") return { type, id, confirmed: answer === YES }
    return { type, id, value: answer }
  }
}

function questionOf(request: RpcExtensionUIRequest): Question | undefined {
  if (!isDialog(request)) return undefined
  const { id, title } = request
  const timeLimit = "timeout" in request ? request.timeout : undefined
  const limited = timeLimit ? { timeLimit } : {}
  switch (request.method) {
    case "select":
      return { id, title, kind: "choose", choices: request.options, ...limited }
    case "confirm":
      return { id, title, kind: "yes_no", detail: request.message, ...limited }
    case "input":
      return {
        id,
        title,
        kind: "text",
        ...(request.placeholder ? { placeholder: request.placeholder } : {}),
        ...limited,
      }
    case "editor":
      return {
        id,
        title,
        kind: "text",
        long: true,
        ...(request.prefill ? { prefill: request.prefill } : {}),
      }
  }
}

const DIALOGS = new Set(["select", "confirm", "input", "editor"])
const isDialog = (request: RpcExtensionUIRequest): request is Dialog =>
  DIALOGS.has(request.method)
