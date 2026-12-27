/*
 * Extension Settings (contexts/extensions/CONTEXT.md): the choices an
 * Extension's Manifest offers each Project. Pure: what a chosen value may
 * be, and what each Setting is for a Project.
 */

/** A value a Setting can't take. Its message says what it takes. */
export class SettingRefusal extends Error {
  override name = "SettingRefusal"
}

/**
 * A folder inside the Project, as a relative path with `/` between its
 * names: "design/mocks", never "../elsewhere", "/tmp" or ".git".
 */
export function projectFolder(value: string): string {
  const parts = value
    .trim()
    .replaceAll("\\", "/")
    .split("/")
    .filter((part) => part !== "" && part !== ".")
  if (value.trim().startsWith("/") || /^[a-zA-Z]:/.test(value.trim()))
    throw new SettingRefusal("A folder inside the Project, as a relative path.")
  if (parts.length === 0)
    throw new SettingRefusal(
      "A folder inside the Project, not the Project itself."
    )
  if (parts.includes(".."))
    throw new SettingRefusal("A folder inside the Project, without “..”.")
  if (parts[0] === ".git")
    throw new SettingRefusal("A folder inside the Project, outside .git.")
  return parts.join("/")
}
