import { useSyncExternalStore } from "react"

/*
 * Ask before discarding: whether Discard and Discard all in the Changes
 * View ask first. Kept by this Workbench, like Appearance, not by the
 * Host; on unless I've said not to, so only "off" is stored.
 */

export const ASK_DISCARD_STORAGE_KEY = "workbench:ask-discard"

const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return window.localStorage.getItem(ASK_DISCARD_STORAGE_KEY) !== "off"
  } catch {
    return true
  }
}

/** Turn Ask before discarding on or off, here and in every listener. */
export function setAskBeforeDiscarding(ask: boolean): void {
  try {
    if (ask) window.localStorage.removeItem(ASK_DISCARD_STORAGE_KEY)
    else window.localStorage.setItem(ASK_DISCARD_STORAGE_KEY, "off")
  } catch {
    // Storage full or unavailable.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Another window of this Workbench changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === ASK_DISCARD_STORAGE_KEY) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

/** Whether Discard asks first. */
export const useAskBeforeDiscarding = () =>
  useSyncExternalStore(subscribe, read, () => true)
