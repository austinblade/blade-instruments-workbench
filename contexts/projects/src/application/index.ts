// The use cases. Each takes its ports as arguments, so a test passes fakes
// and apps/host passes adapters.
export { agentsFor, hostAgents } from "./agents.ts"
export { findFiles } from "./find-files.ts"
export { browseFolders, projectBranch } from "./folders.ts"
export { hostSkills, skillsFor } from "./skills.ts"
export { createProjectSettings, type ProjectSettingsStore } from "./settings.ts"
export type {
  AgentFolders,
  HostFolders,
  ListedFolder,
  ProjectFolder,
  SkillFolders,
} from "./ports/index.ts"
export type {
  AgentFile,
  FoundAgent,
  FoundSkill,
  OfferedAgent,
  OfferedSkill,
  SkillFile,
} from "../domain/index.ts"
