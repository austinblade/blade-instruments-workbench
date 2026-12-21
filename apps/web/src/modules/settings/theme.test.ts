import { afterEach, describe, expect, it } from "vitest"

import {
  THEME_STORAGE_KEY,
  applyTheme,
  loadThemePreference,
  resolveDark,
  saveThemePreference,
} from "./theme"

describe("theme", () => {
  afterEach(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY)
    document.documentElement.classList.remove("dark")
  })

  it("defaults to system and ignores unknown stored values", () => {
    expect(loadThemePreference()).toBe("system")
    window.localStorage.setItem(THEME_STORAGE_KEY, "sepia")
    expect(loadThemePreference()).toBe("system")
  })

  it("persists light and dark, and clears storage for system", () => {
    saveThemePreference("dark")
    expect(loadThemePreference()).toBe("dark")
    saveThemePreference("light")
    expect(loadThemePreference()).toBe("light")
    saveThemePreference("system")
    expect(loadThemePreference()).toBe("system")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })

  it("resolves dark from preference or system", () => {
    expect(resolveDark("system", true)).toBe(true)
    expect(resolveDark("system", false)).toBe(false)
    expect(resolveDark("dark", false)).toBe(true)
    expect(resolveDark("light", true)).toBe(false)
  })

  it("toggles the dark class on the document element", () => {
    applyTheme("dark", { matches: false })
    expect(document.documentElement.classList.contains("dark")).toBe(true)
    applyTheme("light", { matches: true })
    expect(document.documentElement.classList.contains("dark")).toBe(false)
    applyTheme("system", { matches: true })
    expect(document.documentElement.classList.contains("dark")).toBe(true)
  })
})
