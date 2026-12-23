import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import {
  applyTheme,
  loadThemePreference,
  saveThemePreference,
  subscribeSystemTheme,
  type ThemePreference,
} from "./theme"

type ThemeContextValue = {
  preference: ThemePreference
  setPreference: (next: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: "system",
  setPreference: () => {},
})

export function useTheme() {
  return useContext(ThemeContext)
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] =
    useState<ThemePreference>(loadThemePreference)

  const setPreference = useCallback((next: ThemePreference) => {
    saveThemePreference(next)
    setPreferenceState(next)
  }, [])

  useLayoutEffect(() => {
    applyTheme(preference)
  }, [preference])

  useEffect(() => {
    if (preference !== "system") return
    return subscribeSystemTheme(() => applyTheme("system"))
  }, [preference])

  return (
    <ThemeContext.Provider value={{ preference, setPreference }}>
      {children}
    </ThemeContext.Provider>
  )
}

const OPTIONS: readonly {
  value: ThemePreference
  label: string
  icon: ReactNode
}[] = [
  { value: "system", label: "System", icon: <MonitorIcon /> },
  { value: "light", label: "Light", icon: <SunIcon /> },
  { value: "dark", label: "Dark", icon: <MoonIcon /> },
]

export function AppearanceSection() {
  const { preference, setPreference } = useTheme()

  return (
    <div data-appearance className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6 last:border-b-0 last:pb-0">
        <div className="flex flex-col gap-1">
          <p className="text-body font-medium text-foreground">Theme</p>
          <p className="text-small text-muted-foreground">
            Follows your system when set to System.
          </p>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          value={preference}
          aria-label="Theme"
          // Narrow, the three share the row rather than run past it.
          className="w-full sm:w-auto"
          onValueChange={(value) => {
            if (value === "system" || value === "light" || value === "dark") {
              setPreference(value)
            }
          }}
        >
          {OPTIONS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="min-w-0 flex-1 gap-2 px-2 sm:flex-none sm:px-3"
            >
              {option.icon}
              <span>{option.label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  )
}
