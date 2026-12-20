import type {
  ModelProvider,
  SignInMethod,
  SignInStep,
  SignInUsing,
} from "@workbench/host-api"
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
} from "lucide-react"
import { useEffect, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useHost, useSignIn } from "@/modules/connection"

import { openPage } from "./open-page"

/*
 * The sign-in dialogs, one per Method, over Settings. Each follows its
 * Sign-in on the Host, closes once it is signed in, and cancels it when
 * the person gives up. A Credential goes to the Host and never comes back.
 */

export type SigningIn = { provider: ModelProvider; method: SignInMethod }

type Props = { signingIn: SigningIn; onClose: () => void }

export function SignInDialog(props: Props) {
  switch (props.signingIn.method) {
    case "api_key":
      return <ApiKeyDialog {...props} />
    case "browser":
      return <BrowserDialog {...props} />
    case "device_code":
      return <DeviceCodeDialog {...props} />
  }
}

const ENDED = new Set<SignInStep["kind"]>(["signed_in", "failed", "cancelled"])

/** A Sign-in on the Host, followed: started, answered, cancelled. */
function useSignInFlow(provider: ModelProvider, onClose: () => void) {
  const host = useHost()
  const [id, setId] = useState<string>()
  const [refused, setRefused] = useState<string>()
  const step = useSignIn(id)?.step
  const running = id !== undefined && (!step || !ENDED.has(step.kind))

  useEffect(() => {
    if (step?.kind === "signed_in") onClose()
  }, [step?.kind, onClose])

  return {
    id,
    step,
    running,
    error: refused ?? (step?.kind === "failed" ? step.error : undefined),
    async start(using: SignInUsing) {
      setRefused(undefined)
      try {
        setId(await host.signIn(provider.id, using))
      } catch (failed) {
        setRefused((failed as Error).message)
      }
    },
    answer(code: string) {
      if (id) void host.answerSignIn(id, code).catch(() => {})
    },
    cancel() {
      if (id && running) void host.cancelSignIn(id).catch(() => {})
      onClose()
    },
  }
}

/** A browser or device code Sign-in starts as its dialog opens. */
function useStartedFlow({ provider, method }: SigningIn, onClose: () => void) {
  const flow = useSignInFlow(provider, onClose)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void flow.start({ method } as SignInUsing)
  }, [flow, method])
  return flow
}

/** The last step of `kind`, kept while later steps (progress) go by. */
function useLast<K extends SignInStep["kind"]>(
  step: SignInStep | undefined,
  kind: K
) {
  const [last, setLast] = useState<Extract<SignInStep, { kind: K }>>()
  useEffect(() => {
    if (step?.kind === kind) setLast(step as Extract<SignInStep, { kind: K }>)
  }, [step, kind])
  return last
}

function Said({ step, error }: { step?: SignInStep; error?: string }) {
  if (error)
    return (
      <p role="alert" className="text-small text-destructive">
        {error}
      </p>
    )
  if (step?.kind === "progress")
    return (
      <p role="status" className="text-small text-muted-foreground">
        {step.text}
      </p>
    )
  return null
}

function ApiKeyDialog({ signingIn: { provider }, onClose }: Props) {
  const flow = useSignInFlow(provider, onClose)
  const [key, setKey] = useState("")
  const save = (event: FormEvent) => {
    event.preventDefault()
    if (key.trim()) void flow.start({ method: "api_key", key: key.trim() })
  }
  return (
    <Dialog open onOpenChange={(open) => open || flow.cancel()}>
      <DialogContent data-sign-in="api_key" showCloseButton={false}>
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{provider.name} API key</DialogTitle>
            <DialogDescription>
              It stays on this Host, and is never shown again.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="api-key">API key</Label>
            <Input
              id="api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="font-mono text-code"
              value={key}
              aria-invalid={flow.error ? true : undefined}
              onChange={(event) => setKey(event.target.value)}
            />
            <Said error={flow.error} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={flow.cancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={!key.trim()} pending={flow.running}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function BrowserDialog({ signingIn, onClose }: Props) {
  const flow = useStartedFlow(signingIn, onClose)
  const page = useLast(flow.step, "open_page")
  const [code, setCode] = useState("")
  // The page opens by itself once the Host says where. A browser may block
  // it as a popup, which is what "It didn't open" is for.
  const opened = useRef(false)
  useEffect(() => {
    if (!page || opened.current) return
    opened.current = true
    openPage(page.url)
  }, [page])
  const paste = (event: FormEvent) => {
    event.preventDefault()
    if (code.trim()) flow.answer(code.trim())
  }
  return (
    <Dialog open onOpenChange={(open) => open || flow.cancel()}>
      <DialogContent data-sign-in="browser" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Sign in with {signingIn.provider.name}</DialogTitle>
          <DialogDescription>
            {page
              ? "Finish signing in on the page that opened."
              : "Opening the sign-in page…"}
          </DialogDescription>
        </DialogHeader>
        <Said step={flow.step} error={flow.error} />
        <Collapsible className="grid gap-3">
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="group justify-start self-start px-2"
            >
              <ChevronRightIcon className="group-data-[state=open]:rotate-90" />
              It didn't open, or asked for a code
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="grid gap-4">
            <Button
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={!page}
              onClick={() => page && openPage(page.url)}
            >
              Open the sign-in page
              <ArrowUpRightIcon />
            </Button>
            {page?.pasteCode !== false && (
              <form onSubmit={paste} className="grid gap-2">
                <Label htmlFor="sign-in-code">Paste the code</Label>
                <div className="flex gap-2">
                  <Input
                    id="sign-in-code"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono text-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={!code.trim() || !flow.running}
                  >
                    Continue
                  </Button>
                </div>
              </form>
            )}
          </CollapsibleContent>
        </Collapsible>
        <DialogFooter>
          <Button variant="outline" onClick={flow.cancel}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeviceCodeDialog({ signingIn, onClose }: Props) {
  const flow = useStartedFlow(signingIn, onClose)
  const shown = useLast(flow.step, "enter_code")
  const site = shown?.site ?? signingIn.provider.name
  const [copied, setCopied] = useState(false)
  const copy = () => {
    if (!shown) return
    void navigator.clipboard?.writeText(shown.code).then(
      () => setCopied(true),
      () => {}
    )
  }
  return (
    <Dialog open onOpenChange={(open) => open || flow.cancel()}>
      <DialogContent data-sign-in="device_code" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Sign in with {site}</DialogTitle>
          <DialogDescription>
            {shown ? `Enter this code on ${site}.` : "Asking for a code…"}
          </DialogDescription>
        </DialogHeader>
        {shown && (
          <>
            <p
              data-device-code
              data-site={shown.site}
              className="font-pixel text-pixel-large tracking-tight select-all"
            >
              {shown.code}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={copy}>
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openPage(shown.url)}
              >
                Open {site}
                <ArrowUpRightIcon />
              </Button>
            </div>
          </>
        )}
        <Said step={flow.step} error={flow.error} />
        {flow.running && !flow.error && (
          <p role="status" className="text-small text-muted-foreground">
            Waiting for {site}…
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={flow.cancel}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
