import {
  BookOpenIcon,
  PaletteIcon,
  PuzzleIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  UsersRoundIcon,
} from "lucide-react"
import { createContext, useContext, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { AccountsSection } from "./accounts"
import { AppearanceSection, ThemeProvider } from "./appearance"
import { ExtensionsSection } from "./extensions"
import { GeneralSection } from "./general"
import { SkillsSection } from "./skills"
import { updateReady, useUpdates } from "./updates"

/*
 * Settings (apps/web/CONTEXT.md): a large modal over the Document, its
 * sections listed down the left under a search, the open one filling the
 * rest under its own header. The Document underneath stays as it was.
 */

export type SectionId =
  "general" | "accounts" | "appearance" | "skills" | "extensions"

type Section = {
  id: SectionId
  title: string
  blurb: string
  icon: ReactNode
  /** What else the search finds it by. */
  keywords: string
  body: () => ReactNode
}

const SECTIONS: Section[] = [
  {
    id: "general",
    title: "General",
    blurb: "This copy of Workbench and how it stays current.",
    icon: <SlidersHorizontalIcon />,
    keywords: "version update updates restart download about",
    body: () => <GeneralSection />,
  },
  {
    id: "accounts",
    title: "Accounts",
    blurb:
      "The model providers the Agent can use. Your credentials stay on this Host.",
    icon: <UsersRoundIcon />,
    keywords: "model providers sign in sign out api key credentials login",
    body: () => <AccountsSection />,
  },
  {
    id: "appearance",
    title: "Appearance",
    blurb: "How the Workbench looks.",
    icon: <PaletteIcon />,
    keywords: "theme light dark system appearance",
    body: () => <AppearanceSection />,
  },
  {
    id: "skills",
    title: "Skills",
    blurb:
      "Ways of working the Agent can follow. Type / in the Composer to use one.",
    icon: <BookOpenIcon />,
    keywords: "skill skills slash commands SKILL.md agents",
    body: () => <SkillsSection />,
  },
  {
    id: "extensions",
    title: "Extensions",
    blurb:
      "Optional capabilities enabled per Project. Changes apply to new Sessions.",
    icon: <PuzzleIcon />,
    keywords: "extensions viewer views agent tools",
    body: () => <ExtensionsSection />,
  },
]

type SettingsControl = {
  open: (section?: SectionId) => void
  close: () => void
  toggle: () => void
  isOpen: boolean
}

const SettingsContext = createContext<SettingsControl>({
  open: () => {},
  close: () => {},
  toggle: () => {},
  isOpen: false,
})

/** Opens Settings, at General unless told which section. */
export const useOpenSettings = () => useContext(SettingsContext).open

/** Full control of Settings (open, close, toggle, isOpen). */
export const useSettings = () => useContext(SettingsContext)

/** Settings, mounted once around the Workbench, and the way to open it. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<SectionId>()
  return (
    <ThemeProvider>
      <SettingsContext.Provider
        value={{
          open: (section) => setOpen(section ?? "general"),
          close: () => setOpen(undefined),
          toggle: () => setOpen((current) => (current ? undefined : "general")),
          isOpen: open !== undefined,
        }}
      >
        {children}
        {open && (
          <SettingsDialog
            section={open}
            onSection={setOpen}
            onClose={() => setOpen(undefined)}
          />
        )}
      </SettingsContext.Provider>
    </ThemeProvider>
  )
}

/**
 * Beside the gear, only once an Update is fetched: says so, quietly, and
 * opens Settings at General, where I choose when to restart.
 */
export function UpdateNotice() {
  const openSettings = useOpenSettings()
  if (!updateReady(useUpdates())) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-2 px-2 text-xs text-muted-foreground hover:text-foreground"
      onClick={() => openSettings("general")}
    >
      <span aria-hidden className="size-2 bg-celadon" />
      Update ready
    </Button>
  )
}

/** The gear at the Rail's foot. */
export function SettingsButton() {
  const openSettings = useOpenSettings()
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Settings"
      onClick={() => openSettings()}
    >
      <SettingsIcon />
    </Button>
  )
}

const matches = (section: Section, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const text = `${section.title} ${section.keywords}`.toLowerCase()
  return words.every((word) => text.includes(word))
}

function SettingsDialog({
  section: id,
  onSection,
  onClose,
}: {
  section: SectionId
  onSection: (section: SectionId) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const ready = updateReady(useUpdates())
  const section = SECTIONS.find((s) => s.id === id) ?? SECTIONS[0]!
  const listed = SECTIONS.filter((s) => matches(s, query))
  return (
    <Dialog open onOpenChange={(open) => open || onClose()}>
      <DialogContent
        data-settings={section.id}
        aria-describedby={`settings-${section.id}-blurb`}
        className="inset-y-4 flex max-w-settings translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:inset-y-12 sm:flex-row lg:inset-y-24"
        // Escape in a search clears it before it closes Settings.
        onEscapeKeyDown={(event) => {
          if (!query) return
          event.preventDefault()
          setQuery("")
        }}
      >
        <div className="flex shrink-0 flex-col gap-3 border-b border-rule bg-paper-well p-4 sm:w-56 sm:border-r sm:border-b-0">
          <DialogTitle className="text-body">Settings</DialogTitle>
          <Input
            type="search"
            aria-label="Search settings"
            placeholder="Search"
            className="h-8 text-small"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <nav
            aria-label="Settings sections"
            // Narrow, the sections run in a row that scrolls.
            className="flex flex-row gap-1 overflow-x-auto sm:flex-col"
          >
            {listed.map((s) => (
              <Button
                key={s.id}
                variant="ghost"
                size="sm"
                aria-current={s.id === section.id ? "page" : undefined}
                className={cn(
                  "justify-start px-2",
                  s.id === section.id && "bg-paper hover:bg-paper"
                )}
                onClick={() => onSection(s.id)}
              >
                {s.icon}
                {s.title}
                {s.id === "general" && ready && (
                  <span
                    aria-hidden
                    data-update-mark
                    className="ml-auto size-2 bg-celadon"
                  />
                )}
              </Button>
            ))}
            {listed.length === 0 && (
              <p className="px-2 text-small text-muted-foreground">
                No setting matches “{query.trim()}”.
              </p>
            )}
          </nav>
        </div>
        <section
          aria-labelledby={`settings-${section.id}`}
          className="flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <header className="shrink-0 border-b border-rule py-4 pr-12 pl-6">
            <h2
              id={`settings-${section.id}`}
              className="text-subhead font-medium"
            >
              {section.title}
            </h2>
            <DialogDescription id={`settings-${section.id}-blurb`}>
              {section.blurb}
            </DialogDescription>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            {section.body()}
          </div>
        </section>
      </DialogContent>
    </Dialog>
  )
}
