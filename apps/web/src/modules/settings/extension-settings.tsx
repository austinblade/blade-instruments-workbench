import { useState } from "react"
import type { ExtensionInfo, ExtensionSettingInfo } from "@workbench/host-api"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { useHost } from "@/modules/connection"

/*
 * An Enabled Extension's Settings (adr/0014), under its switch. The only
 * kind is a `project-folder`: a folder inside the Project, typed after the
 * Project's path and saved on Enter or when the field is left. The Host
 * refuses a folder outside the Project, and says why.
 */
export function ExtensionSettings({
  project,
  extension,
  onListed,
}: {
  project: string
  extension: ExtensionInfo
  onListed: (extensions: ExtensionInfo[]) => void
}) {
  if (!extension.enabled || extension.settings.length === 0) return null
  return (
    <div className="mt-3 flex flex-col gap-4">
      {extension.settings.map((setting) => (
        <FolderSetting
          // A new value from the Host starts the field again from it.
          key={`${setting.key}:${setting.value}`}
          project={project}
          extensionId={extension.id}
          setting={setting}
          onListed={onListed}
        />
      ))}
    </div>
  )
}

function FolderSetting({
  project,
  extensionId,
  setting,
  onListed,
}: {
  project: string
  extensionId: string
  setting: ExtensionSettingInfo
  onListed: (extensions: ExtensionInfo[]) => void
}) {
  const host = useHost()
  const [draft, setDraft] = useState(setting.value)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const id = `setting-${extensionId}-${setting.key}`

  async function save(value: string | null) {
    if (value !== null && value.trim() === setting.value) return
    setBusy(true)
    setError(undefined)
    try {
      onListed(
        await host.setExtensionSetting(project, extensionId, setting.key, value)
      )
    } catch (reason) {
      setError(
        (reason instanceof Error && reason.message) ||
          "Couldn’t choose that folder. Try again."
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2" data-extension-setting={setting.key}>
      <label htmlFor={id} className="text-small font-medium text-foreground">
        {setting.label}
      </label>
      <div className="flex items-center gap-2">
        <InputGroup className="h-8">
          <InputGroupAddon>
            <InputGroupText className="font-mono text-xs" title={project}>
              {`${project.replace(/[/\\]+$/, "")}/`}
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id={id}
            aria-label={setting.label}
            aria-invalid={error ? true : undefined}
            className="font-mono text-small"
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => void save(draft)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void save(draft)
              if (event.key === "Escape") setDraft(setting.value)
            }}
          />
        </InputGroup>
        {setting.value !== setting.default && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void save(null)}
          >
            Reset
          </Button>
        )}
      </div>
      <p className="text-small text-muted-foreground">
        {setting.value === setting.default ? "Default. " : ""}
        {setting.description}
      </p>
      {error && (
        <p role="alert" className="text-small text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
