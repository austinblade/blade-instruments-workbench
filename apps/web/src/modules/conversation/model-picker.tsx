import type { Model, ModelChoice, ThinkingLevel } from "@workbench/host-api"
import { ChevronDownIcon, SearchIcon } from "lucide-react"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import {
  byProvider,
  choiceKey,
  modelKey,
  olderVersions,
  search,
} from "./model-catalog"

type Props = {
  /** What the Session runs on, if anything yet. */
  current: ModelChoice | null
  models: readonly Model[]
  /** What a provider is called, by its id. */
  providerName: (providerId: string) => string
  choose: (model: Model) => void
  /** Whether `current` is the Default Model already. */
  isDefault: boolean
  saveDefault: () => Promise<void>
  /** The Thinking Levels `current` supports, chosen in the same menu. */
  thinking?: {
    level: ThinkingLevel
    levels: readonly ThinkingLevel[]
    choose: (level: ThinkingLevel) => void
  }
  compact?: boolean
}

/** A provider's mark: the first letter of its name, in a box. */
function Mark({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-4 shrink-0 place-items-center border border-rule font-pixel text-pixel-label text-graphite uppercase"
    >
      {name.charAt(0)}
    </span>
  )
}

/**
 * The search at the head of the menu, which takes focus as it mounts. Its
 * keys stop here, or the menu would read each letter as typeahead; the
 * down arrow steps into the results, and Escape still closes the menu.
 */
function Filter({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") return
    event.stopPropagation()
    if (event.key !== "ArrowDown") return
    event.preventDefault()
    event.currentTarget
      .closest("[role=menu]")
      ?.querySelector<HTMLElement>("[role^=menuitem]")
      ?.focus()
  }
  return (
    <div className="-mx-1 mb-1 flex h-8 items-center gap-2 border-b border-rule px-3">
      <SearchIcon aria-hidden="true" className="size-4 text-graphite" />
      <input
        ref={ref}
        type="search"
        aria-label="Search models"
        placeholder="Search models"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className="w-full min-w-0 bg-transparent text-small outline-none placeholder:text-muted-foreground"
      />
    </div>
  )
}

/**
 * A letter typed while a row has focus goes back to the search, so moving
 * the mouse while typing doesn't hand the rest of the word to typeahead.
 */
function retypeIntoFilter(event: KeyboardEvent<HTMLElement>) {
  if (event.key.length !== 1 || event.metaKey || event.ctrlKey) return
  if ((event.target as Element).closest("[role=menu]") !== event.currentTarget)
    return
  const filter = event.currentTarget.querySelector<HTMLInputElement>("input")
  if (!filter || event.target === filter) return
  event.stopPropagation()
  filter.focus()
}

const COMPACT_TRIGGER =
  "gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"

function triggerProps(compact: boolean) {
  return {
    button: compact ? COMPACT_TRIGGER : undefined,
    chevron: compact ? "size-3 text-graphite" : "text-graphite",
  }
}

/** What the trigger calls the current Model: its name, as the menu does. */
function nameOf(current: ModelChoice | null, models: readonly Model[]) {
  if (!current) return "Choose a model"
  const key = choiceKey(current)
  return models.find((m) => modelKey(m) === key)?.name ?? current.modelId
}

/**
 * The Thinking Levels, side by side in the model menu. Choosing one leaves
 * the menu open: it is a setting of the Model above it, not a destination.
 */
function ThinkingLevels({
  level,
  levels,
  choose,
}: NonNullable<Props["thinking"]>) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>Thinking</DropdownMenuLabel>
      <div className="mx-2 mb-1 flex border border-rule">
        {levels.map((option) => (
          <DropdownMenuItem
            key={option}
            role="menuitemradio"
            aria-checked={option === level}
            data-thinking-level={option}
            className="flex-1 justify-center border-rule px-1 text-xs not-first:border-l aria-checked:bg-paper-well aria-checked:text-foreground"
            onSelect={(event) => {
              event.preventDefault()
              choose(option)
            }}
          >
            {option}
          </DropdownMenuItem>
        ))}
      </div>
    </DropdownMenuGroup>
  )
}

/** What the trigger is called: the Model, and its Thinking Level. */
function labelOf(
  named: string,
  current: ModelChoice | null,
  thinking: Props["thinking"]
) {
  if (!current) return "Choose a model"
  return thinking
    ? `Model: ${named}, thinking ${thinking.level}`
    : `Model: ${named}`
}

/** Under the Models: the Thinking Level, then Save as default. */
function MenuFoot({
  thinking,
  saved,
  save,
}: {
  thinking: Props["thinking"]
  saved: boolean
  save: () => void
}) {
  return (
    <>
      {thinking && (
        <>
          <DropdownMenuSeparator />
          <ThinkingLevels {...thinking} />
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-save-default={saved ? "saved" : ""}
        onSelect={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <span className="flex flex-col">
          <span>Save as default</span>
          <span className="text-muted-foreground">
            {saved ? "Saved" : "For new Sessions"}
          </span>
        </span>
      </DropdownMenuItem>
    </>
  )
}

/**
 * The model picker on the Composer: providers first, each opening onto its
 * Models, or the Models at once with only one provider; a search across
 * them all; older versions out of the way until asked; the Thinking Level;
 * and Save as default, for new Sessions.
 */
export function ModelPicker({
  current,
  models,
  providerName,
  choose,
  isDefault,
  saveDefault,
  thinking,
  compact = false,
}: Props) {
  const [query, setQuery] = useState("")
  const [showOlder, setShowOlder] = useState(false)
  const [saved, setSaved] = useState(false)
  const currentKey = current ? choiceKey(current) : undefined
  const older = olderVersions(models)
  const hidden = (model: Model) =>
    older.has(modelKey(model)) && modelKey(model) !== currentKey
  const groups = byProvider(models)
  const matches = query.trim() ? search(models, query) : undefined
  const named = nameOf(current, models)

  const row = (model: Model) => (
    <DropdownMenuCheckboxItem
      key={modelKey(model)}
      data-model={modelKey(model)}
      checked={modelKey(model) === currentKey}
      onSelect={() => choose(model)}
    >
      <span className="min-w-0 truncate">{model.name}</span>
    </DropdownMenuCheckboxItem>
  )

  /** A list's rows, older versions hidden unless shown, and their toggle. */
  const browse = (list: readonly Model[]) => {
    const tucked = list.filter(hidden).length
    return (
      <>
        {(showOlder ? list : list.filter((m) => !hidden(m))).map(row)}
        {tucked > 0 && (
          <>
            <DropdownMenuSeparator />
            {/* It stays open: it changes what the list shows. */}
            <DropdownMenuItem
              data-older={showOlder ? "shown" : "hidden"}
              className="text-muted-foreground"
              onSelect={(event) => {
                event.preventDefault()
                setShowOlder(!showOlder)
              }}
            >
              {showOlder
                ? "Hide older versions"
                : `Show ${tucked} older ${tucked === 1 ? "version" : "versions"}`}
            </DropdownMenuItem>
          </>
        )}
      </>
    )
  }

  const list = () => {
    if (models.length === 0)
      return (
        <p className="px-2 py-2 text-small text-muted-foreground">
          Sign in to a model provider to choose a model.
        </p>
      )
    if (matches) {
      if (matches.length === 0)
        return (
          <p className="px-2 py-2 text-small text-muted-foreground">
            No model matches.
          </p>
        )
      return byProvider(matches).map((group, i) => (
        <DropdownMenuGroup
          key={group.providerId}
          data-provider-group={group.providerId}
        >
          {i > 0 && <DropdownMenuSeparator />}
          <DropdownMenuLabel className="flex items-center gap-2">
            <Mark name={providerName(group.providerId)} />
            {providerName(group.providerId)}
          </DropdownMenuLabel>
          {group.models.map(row)}
        </DropdownMenuGroup>
      ))
    }
    if (groups.length === 1)
      return (
        <>
          <DropdownMenuLabel>Model</DropdownMenuLabel>
          {browse(models)}
        </>
      )
    return (
      <>
        <DropdownMenuLabel>Provider</DropdownMenuLabel>
        {groups.map((group) => {
          const selected = group.models.find((m) => modelKey(m) === currentKey)
          return (
            <DropdownMenuSub key={group.providerId}>
              <DropdownMenuSubTrigger data-provider={group.providerId}>
                <Mark name={providerName(group.providerId)} />
                <span className="flex min-w-0 flex-col">
                  <span>{providerName(group.providerId)}</span>
                  <span className="truncate text-muted-foreground">
                    {selected?.name ??
                      `${group.models.length} ${group.models.length === 1 ? "model" : "models"}`}
                  </span>
                </span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-64">
                {browse(group.models)}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )
        })}
      </>
    )
  }

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) return
        setQuery("")
        setShowOlder(false)
        setSaved(false)
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-model-picker={currentKey ?? ""}
          data-thinking={thinking?.level}
          title={current ? `Model: ${currentKey}` : "Choose a model"}
          aria-label={labelOf(named, current, thinking)}
          className={triggerProps(compact).button}
        >
          {current && <Mark name={providerName(current.providerId)} />}
          <span className="max-w-40 truncate">{named}</span>
          {thinking && (
            <span className="text-graphite">· {thinking.level}</span>
          )}
          <ChevronDownIcon
            aria-hidden="true"
            className={triggerProps(compact).chevron}
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        data-model-menu
        className="w-72 max-w-full"
        onKeyDownCapture={retypeIntoFilter}
      >
        <Filter value={query} onChange={setQuery} />
        {list()}
        {!matches && current && (
          <MenuFoot
            thinking={thinking}
            saved={isDefault || saved}
            save={() => void saveDefault().then(() => setSaved(true))}
          />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
