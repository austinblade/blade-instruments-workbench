export type ThemePreference = "system" | "light" | "dark"

export const THEME_STORAGE_KEY = "workbench:theme"

const DARK_MEDIA = "(prefers-color-scheme: dark)"

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark"
}

export function loadThemePreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isThemePreference(raw) ? raw : "system"
  } catch {
    return "system"
  }
}

export function saveThemePreference(preference: ThemePreference): void {
  try {
    if (preference === "system") {
      window.localStorage.removeItem(THEME_STORAGE_KEY)
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference)
    }
  } catch {
    // Storage full or unavailable.
  }
}

export function resolveDark(
  preference: ThemePreference,
  systemDark: boolean
): boolean {
  if (preference === "dark") return true
  if (preference === "light") return false
  return systemDark
}

export function applyTheme(
  preference: ThemePreference,
  media: Pick<MediaQueryList, "matches"> = window.matchMedia(DARK_MEDIA)
): boolean {
  const dark = resolveDark(preference, media.matches)
  document.documentElement.classList.toggle("dark", dark)
  return dark
}

export function subscribeSystemTheme(
  onChange: () => void,
  media: MediaQueryList = window.matchMedia(DARK_MEDIA)
): () => void {
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

/**
 * Tiny inline script run in `<head>` before first paint so dark mode never
 * flashes light on reload or Desktop launch.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var d=t==="dark"||(t!=="light"&&matchMedia("${DARK_MEDIA}").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`
