// Entities, values and pure rules. Imports only kernel, host-api and
// itself; time, randomness and I/O come through the application's ports.
export { MOST_FOUND, rankFiles } from "./find-files.ts"
export {
  folderSkills,
  offeredSkills,
  readSkill,
  type FoundSkill,
  type OfferedSkill,
  type SkillFile,
} from "./skills.ts"
