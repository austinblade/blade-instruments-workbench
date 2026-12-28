/*
 * Ports for the extensions context (contexts/extensions/CONTEXT.md).
 */

/** Per-Project map of `extensionId -> enabled` overrides persisted by the Host. */
export interface ExtensionSettingsStore {
  read(project: string): Promise<Readonly<Record<string, boolean>>>
  write(project: string, extensionId: string, enabled: boolean): Promise<void>
}

/**
 * Per-Project Extension Setting values a person chose, by Extension id and
 * Setting key, persisted by the Host. A null write forgets the choice.
 */
export interface ExtensionValuesStore {
  read(
    project: string
  ): Promise<Readonly<Record<string, Readonly<Record<string, string>>>>>
  write(
    project: string,
    extensionId: string,
    key: string,
    value: string | null
  ): Promise<void>
}
