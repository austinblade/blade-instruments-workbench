import { rankFiles } from "../domain/index.ts"
import type { ProjectFolder } from "./ports/index.ts"

/**
 * Find the Project Files in `project` whose names best match `query`, best
 * first, as `@` does in the Composer (CONTEXT.md, Project File).
 */
export async function findFiles(
  folder: ProjectFolder,
  project: string,
  query: string
) {
  return rankFiles(await folder.files(project), query)
}
