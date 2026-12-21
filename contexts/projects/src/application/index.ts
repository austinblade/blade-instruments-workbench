// The use cases. Each takes its ports as arguments, so a test passes fakes
// and apps/host passes adapters.
export { findFiles } from "./find-files.ts"
export { hostSkills, skillsFor } from "./skills.ts"
export type { ProjectFolder, SkillFolders } from "./ports/index.ts"
export type { FoundSkill, OfferedSkill, SkillFile } from "../domain/index.ts"
