import {
  BookOpenIcon,
  BotIcon,
  GaugeIcon,
  PaletteIcon,
  PuzzleIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  UsersRoundIcon,
} from "lucide-react"
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { useProviders } from "@/modules/connection"

import { AccountsSection } from "./accounts"
import { ContextSection } from "./context"
import { AppearanceSection, ThemeProvider } from "./appearance"
import { ExtensionsSection } from "./extensions"
import { GeneralSection } from "./general"
import { Mark } from "./row"
import { AgentsSection } from "./agents"
import { SkillsSection } from "./skills"
import { updateNotice, updateReady, useUpdates } from "./updates"

/*
 * Settings (apps/web/CONTEXT.md): a large modal over the Document, its
 * sections listed down the left under a search, the open one filling the
 * rest under its own header. The Document underneath stays as it was.
 */

export type SectionId =
  | "general"
  | "accounts"
  | "appearance"
  | "context"
  | "skills"
  | "agents"
  | "extensions"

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
    keywords:
      "version update updates restart download about discard ask confirm changes",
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
    id: "context",
    title: "Context",
    blurb:
      "Where the Agent compacts its context. Changes apply from each Session's next Prompt.",
    icon: <GaugeIcon />,
    keywords:
      "context budget compaction compact window tokens summary automatically",
    body: () => <ContextSection />,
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
    id: "agents",
    title: "Agents",
    blurb:
      "Named Agents to start a Session as, or for the Agent to delegate to as Subagents.",
    icon: <BotIcon />,
    keywords:
      "agents named agent subagents delegate AGENT.md reviewer designer",
    body: () => <AgentsSection />,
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
  // What had focus when Settings opened, to go back to as it closes: it is
  // opened from state, so the dialog has no Trigger to return to.
  const opener = useRef<HTMLElement | null>(null)
  const show = (section: SectionId) => {
    if (!open) opener.current = document.activeElement as HTMLElement | null
    setOpen(section)
  }
  return (
    <ThemeProvider>
      <SettingsContext.Provider
        value={{
          open: (section) => show(section ?? "general"),
          close: () => setOpen(undefined),
          toggle: () => (open ? setOpen(undefined) : show("general")),
          isOpen: open !== undefined,
        }}
      >
        {children}
        {open && (
          <SettingsDialog
            section={open}
            onSection={setOpen}
            onClose={() => setOpen(undefined)}
            onCloseAutoFocus={(event) => {
              // Gone (the Set up page, once signed in): the gear, if shown.
              const to = opener.current?.isConnected
                ? opener.current
                : document.querySelector<HTMLElement>("[data-settings-button]")
              if (!to) return
              event.preventDefault()
              to.focus()
            }}
          />
        )}
      </SettingsContext.Provider>
    </ThemeProvider>
  )
}

/**
 * Beside the gear, once an Update is fetched, installing or failed to:
 * says so, quietly, and opens Settings at General, where I choose when to
 * restart.
 */
export function UpdateNotice() {
  const openSettings = useOpenSettings()
  const notice = updateNotice(useUpdates())
  if (!notice) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 gap-2 px-2 text-xs text-muted-foreground hover:text-foreground"
      onClick={() => openSettings("general")}
    >
      <Mark mark={notice.mark} />
      {notice.says}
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
      data-settings-button
      onClick={() => openSettings()}
    >
      <SettingsIcon />
    </Button>
  )
}

const matches = (text: string, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return words.every((word) => text.toLowerCase().includes(word))
}

function SettingsDialog({
  section: id,
  onSection,
  onClose,
  onCloseAutoFocus,
}: {
  section: SectionId
  onSection: (section: SectionId) => void
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const [query, setQuery] = useState("")
  const ready = updateReady(useUpdates())
  const providers = useProviders()
  const section = SECTIONS.find((s) => s.id === id) ?? SECTIONS[0]!
  // Accounts is found by its providers' names too.
  const textOf = (s: Section) =>
    `${s.title} ${s.keywords} ${s.id === "accounts" ? (providers ?? []).map((p) => p.name).join(" ") : ""}`
  const listing = (words: string) =>
    SECTIONS.filter((s) => matches(textOf(s), words))
  const listed = listing(query)
  // A search that no longer lists the open section opens the first it does.
  const search = (words: string) => {
    setQuery(words)
    const found = listing(words)
    if (found.length && !found.some((s) => s.id === section.id))
      onSection(found[0]!.id)
  }
  return (
    <Dialog open onOpenChange={(open) => open || onClose()}>
      <DialogContent
        data-settings={section.id}
        aria-describedby={`settings-${section.id}-blurb`}
        onCloseAutoFocus={onCloseAutoFocus}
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
            onChange={(event) => search(event.target.value)}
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
            <h3
              id={`settings-${section.id}`}
              className="text-subhead font-medium"
            >
              {section.title}
            </h3>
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
