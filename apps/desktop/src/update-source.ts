/** Where Desktop finds, fetches and installs a newer version of itself. */
export type UpdateSource = {
  /** Look for a newer version than the running one: its version, or undefined when current. */
  check(): Promise<{ version: string } | undefined>
  /** Fetch the version `check` found, reporting progress from 0 to 100. */
  download(onProgress: (percent: number) => void): Promise<void>
  /**
   * Quit, install what was fetched, and open again on it. This can take a
   * minute; if it can't, `failed` hears why, and Desktop keeps running.
   */
  install(failed: (reason: string) => void): void
}
