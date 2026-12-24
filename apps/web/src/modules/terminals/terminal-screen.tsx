import type { TerminalSummary } from "@workbench/host-api"
import { FitAddon } from "@xterm/addon-fit"
import { Terminal } from "@xterm/xterm"
import "@xterm/xterm/css/xterm.css"
import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"
import { useHost } from "@/modules/connection"

import { isTerminalShortcut, terminalTheme } from "./theme"

type Props = {
  terminal: TerminalSummary
  active: boolean
  onExited: (id: string, code: number | null) => void
  onRestart: (id: string) => void
}

/**
 * One interactive xterm.js screen attached to a Host Terminal. Stays mounted
 * while hidden so switching shell tabs keeps scrollback and cursor intact.
 */
export function TerminalScreen({
  terminal,
  active,
  onExited,
  onRestart,
}: Props) {
  const host = useHost()
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const statusRef = useRef(terminal.status)
  statusRef.current = terminal.status
  const exitedRef = useRef(onExited)
  exitedRef.current = onExited
  const restartRef = useRef(onRestart)
  restartRef.current = onRestart

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const style = getComputedStyle(el)
    const term = new Terminal({
      fontFamily: style.fontFamily || "JetBrains Mono, monospace",
      fontSize: Number.parseFloat(style.fontSize) || 12,
      lineHeight: 1.35,
      cursorBlink: true,
      allowProposedApi: false,
      macOptionIsMeta: false,
      scrollback: 5000,
      theme: terminalTheme(),
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)
    term.attachCustomKeyEventHandler((event) => !isTerminalShortcut(event))

    termRef.current = term
    fitRef.current = fit

    let disposed = false
    const id = terminal.id

    const offOut = host.onTerminalOutput((tid, data) => {
      if (!disposed && tid === id) term.write(data)
    })
    const offExit = host.onTerminalExited((tid, code) => {
      if (disposed || tid !== id) return
      statusRef.current = "exited"
      const label = code === null ? "signal" : `code ${code}`
      term.write(
        `\r\n\x1b[2m[Terminal exited with ${label} — press any key for a new shell]\x1b[0m\r\n`
      )
      exitedRef.current(id, code)
    })
    const inputSub = term.onData((data) => {
      if (statusRef.current === "exited") {
        restartRef.current(id)
        return
      }
      void host.writeTerminal(id, data).catch(() => {})
    })

    void host
      .attachTerminal(id)
      .then(({ scrollback, terminal: info }) => {
        if (disposed) return
        if (scrollback) term.write(scrollback)
        if (info.status === "exited") {
          statusRef.current = "exited"
          const label =
            info.exitCode === null ? "signal" : `code ${info.exitCode}`
          term.write(
            `\r\n\x1b[2m[Terminal exited with ${label} — press any key for a new shell]\x1b[0m\r\n`
          )
          // It exited before this screen attached: no exit event will come.
          exitedRef.current(id, info.exitCode)
        }
      })
      .catch(() => {})

    const syncSize = () => {
      if (disposed || el.clientWidth === 0 || el.clientHeight === 0) return
      try {
        fit.fit()
        if (term.cols >= 2 && term.rows >= 1) {
          void host.resizeTerminal(id, term.cols, term.rows).catch(() => {})
        }
      } catch {
        // Ignore fit while layout is collapsing.
      }
    }

    const resizeObserver = new ResizeObserver(syncSize)
    resizeObserver.observe(el)

    const themeObserver = new MutationObserver(() => {
      term.options.theme = terminalTheme()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    })

    return () => {
      disposed = true
      themeObserver.disconnect()
      resizeObserver.disconnect()
      inputSub.dispose()
      offOut()
      offExit()
      void host.detachTerminal(id).catch(() => {})
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [host, terminal.id])

  useEffect(() => {
    if (!active) return
    const term = termRef.current
    const fit = fitRef.current
    const el = containerRef.current
    if (!term || !fit || !el) return
    if (el.clientWidth > 0 && el.clientHeight > 0) {
      try {
        fit.fit()
      } catch {
        // Ignore transient zero-size frames.
      }
    }
    term.focus()
  }, [active])

  return (
    <div
      ref={containerRef}
      data-terminal-screen={terminal.id}
      data-terminal-status={terminal.status}
      className={cn(
        "h-full w-full overflow-hidden bg-paper-well p-3 font-mono text-xs",
        !active && "hidden"
      )}
    />
  )
}
