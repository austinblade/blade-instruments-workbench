import type { WorkbenchTabs } from "@/components/ui/workbench"

export const CANVAS_STORAGE_KEY = "workbench:canvas"
const MAX_STORED_DOCUMENTS = 100

export type DocumentCanvasState = {
  readonly open: boolean
  readonly tabs: WorkbenchTabs
}

export const DEFAULT_CANVAS_STATE: DocumentCanvasState = {
  open: false,
  tabs: { ids: [] },
}

const isTabs = (value: unknown): value is WorkbenchTabs => {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  if (
    !Array.isArray(record.ids) ||
    !record.ids.every((id) => typeof id === "string")
  )
    return false
  if (record.showing !== undefined && typeof record.showing !== "string")
    return false
  return true
}

const isDocumentState = (value: unknown): value is DocumentCanvasState => {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  return typeof record.open === "boolean" && isTabs(record.tabs)
}

export function loadCanvasStates(): Record<string, DocumentCanvasState> {
  try {
    const raw = window.localStorage.getItem(CANVAS_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return {}
    const out: Record<string, DocumentCanvasState> = {}
    for (const [key, value] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (isDocumentState(value)) out[key] = value
    }
    return out
  } catch {
    return {}
  }
}

export function saveCanvasStates(
  states: Record<string, DocumentCanvasState>
): void {
  try {
    const entries = Object.entries(states)
    const trimmed =
      entries.length > MAX_STORED_DOCUMENTS
        ? Object.fromEntries(entries.slice(-MAX_STORED_DOCUMENTS))
        : states
    window.localStorage.setItem(CANVAS_STORAGE_KEY, JSON.stringify(trimmed))
  } catch {
    // Ignore quota or private-browsing storage errors.
  }
}

export function canvasStateFor(
  states: Record<string, DocumentCanvasState>,
  key: string
): DocumentCanvasState {
  return states[key] ?? DEFAULT_CANVAS_STATE
}
