/** Choices a person has made for this Project, rather than the defaults. */
export type ProjectSettingsStore = {
  read(projectKey: string): Promise<Readonly<Record<string, boolean>>>
  write(
    projectKey: string,
    extensionId: string,
    enabled: boolean
  ): Promise<void>
}

/** Worktrees of one Project use the same settings even when their paths differ. */
export function createProjectSettings({
  store,
  projectKey,
}: {
  store: ProjectSettingsStore
  projectKey(directory: string): Promise<string>
}) {
  return {
    async read(directory: string) {
      return store.read(await projectKey(directory))
    },
    async write(directory: string, extensionId: string, enabled: boolean) {
      await store.write(await projectKey(directory), extensionId, enabled)
    },
  }
}
