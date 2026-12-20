import { useEffect, useState } from "react"
import { bridge } from "./bridge"

export type Tick = { seq: number; at: string }
export type ConnState = {
  status: "pairing" | "connecting" | "open" | "closed" | "no-token"
  epoch: string | null
  lastSeq: number
  lastTick: Tick | null
  /** How many times the socket has opened. */
  opens: number
  /** Ticks received as replay (seq <= head at hello) across all opens. */
  replayed: number
  /** Times the Host said our position was unknown and we started fresh. */
  resets: number
  /** A seq that wasn't lastSeq + 1 within one epoch. Should stay 0. */
  gaps: number
  log: string[]
}

const KEY = "spike.position"
type Position = { epoch: string; seq: number }

const loadPosition = (): Position | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null")
  } catch {
    return null
  }
}

/** The pairing token: from the Desktop Bridge, or `#token=` in a browser. */
async function pairingToken(): Promise<string | null> {
  const b = bridge()
  if (b) return b.hostToken()
  const fromHash = new URLSearchParams(location.hash.slice(1)).get("token")
  if (fromHash) {
    sessionStorage.setItem("spike.token", fromHash)
    history.replaceState(null, "", location.pathname + location.search)
    return fromHash
  }
  return sessionStorage.getItem("spike.token")
}

let started = false
let state: ConnState = {
  status: "pairing",
  epoch: null,
  lastSeq: 0,
  lastTick: null,
  opens: 0,
  replayed: 0,
  resets: 0,
  gaps: 0,
  log: [],
}
const listeners = new Set<(s: ConnState) => void>()
const set = (patch: Partial<ConnState>, line?: string) => {
  state = {
    ...state,
    ...patch,
    log: line ? [...state.log.slice(-30), `${new Date().toISOString().slice(11, 19)} ${line}`] : state.log,
  }
  window.__spike = state
  listeners.forEach((l) => l(state))
}

async function start() {
  const token = await pairingToken()
  if (!token) return set({ status: "no-token" }, "no pairing token")
  const saved = loadPosition()
  if (saved) set({ epoch: saved.epoch, lastSeq: saved.seq }, `restored position ${saved.epoch}:${saved.seq}`)
  let backoff = 250

  const connect = () => {
    set({ status: "connecting" })
    const q = new URLSearchParams({ token })
    if (state.epoch) {
      q.set("epoch", state.epoch)
      q.set("since", String(state.lastSeq))
    }
    const ws = new WebSocket(`ws://${location.host}/api/events?${q}`)
    let head = 0
    ws.onopen = () => {
      backoff = 250
      set({ status: "open", opens: state.opens + 1 }, "socket open")
    }
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.type === "hello") {
        head = msg.head
        if (msg.reset) {
          set({ epoch: msg.epoch, lastSeq: msg.head, resets: state.resets + 1 },
            `hello: reset to ${msg.epoch}:${msg.head} (${msg.reason})`)
        } else {
          set({}, `hello: resume ${msg.epoch} from ${state.lastSeq}, replaying ${msg.replay}`)
        }
      } else if (msg.type === "tick") {
        const gap = msg.seq !== state.lastSeq + 1
        set({
          lastSeq: msg.seq,
          lastTick: { seq: msg.seq, at: msg.at },
          replayed: state.replayed + (msg.seq <= head ? 1 : 0),
          gaps: state.gaps + (gap ? 1 : 0),
        }, gap ? `GAP: ${state.lastSeq} -> ${msg.seq}` : undefined)
        localStorage.setItem(KEY, JSON.stringify({ epoch: state.epoch, seq: msg.seq }))
      }
    }
    ws.onclose = (ev) => {
      set({ status: "closed" }, `socket closed (${ev.code}), retry in ${backoff}ms`)
      setTimeout(connect, backoff)
      backoff = Math.min(backoff * 2, 4000)
    }
  }
  connect()
}

export function useConnection(): ConnState {
  const [s, setS] = useState(state)
  useEffect(() => {
    listeners.add(setS)
    if (!started) {
      started = true
      void start()
    }
    return () => void listeners.delete(setS)
  }, [])
  return s
}
