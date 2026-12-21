import { beforeEach, describe, expect, it } from "vitest"

import {
  CANVAS_STORAGE_KEY,
  DEFAULT_CANVAS_STATE,
  canvasStateFor,
  loadCanvasStates,
  saveCanvasStates,
} from "./canvas-storage"

describe("canvas-storage", () => {
  beforeEach(() => {
    window.localStorage.removeItem(CANVAS_STORAGE_KEY)
  })

  it("returns empty map when nothing is stored or JSON is invalid", () => {
    expect(loadCanvasStates()).toEqual({})
    window.localStorage.setItem(CANVAS_STORAGE_KEY, "{bad")
    expect(loadCanvasStates()).toEqual({})
  })

  it("round-trips valid Document states and ignores malformed entries", () => {
    saveCanvasStates({
      "/sessions/a": {
        open: true,
        tabs: { ids: ["changes"], showing: "changes" },
      },
    })
    expect(loadCanvasStates()).toEqual({
      "/sessions/a": {
        open: true,
        tabs: { ids: ["changes"], showing: "changes" },
      },
    })

    window.localStorage.setItem(
      CANVAS_STORAGE_KEY,
      JSON.stringify({
        "/sessions/a": { open: true, tabs: { ids: ["changes"] } },
        "/sessions/bad": { open: "yes", tabs: null },
      })
    )
    expect(loadCanvasStates()).toEqual({
      "/sessions/a": { open: true, tabs: { ids: ["changes"] } },
    })
  })

  it("falls back to DEFAULT_CANVAS_STATE for unknown Documents", () => {
    expect(canvasStateFor({}, "/sessions/unknown")).toEqual(
      DEFAULT_CANVAS_STATE
    )
  })
})
