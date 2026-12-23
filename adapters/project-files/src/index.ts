// The projects context's ports over the disk: a Project's folder, where
// git says which files it keeps or else the folder is walked; and skills
// folders, each Skill a folder with a SKILL.md.
export { hostFolders, type HostFoldersOptions } from "./host-folders.ts"
export { projectFiles, type ProjectFilesOptions } from "./project-files.ts"
export { agentFolders, skillFolders } from "./skill-folders.ts"
