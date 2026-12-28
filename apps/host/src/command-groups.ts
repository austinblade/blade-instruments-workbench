import type { Command } from "@workbench/host-api"

/* The Host API's commands by what answers them (host-api.ts). */

export const ACCOUNT_COMMANDS = new Set<Command["type"]>([
  "list_providers",
  "sign_in",
  "answer_sign_in",
  "cancel_sign_in",
  "sign_out",
])

/** What the Host keeps for every Client (host-api's settings.ts). */
export const SETTING_COMMANDS = new Set<Command["type"]>([
  "list_models",
  "save_default_model",
  "read_suggesting",
  "set_suggesting",
  "read_naming",
  "set_naming",
])

/** What a person does within a Session's Run. */
export const RUN_COMMANDS = new Set<Command["type"]>([
  "prompt",
  "read_attachment",
  "remove_prompt",
  "stop_run",
  "answer_question",
  "dismiss_question",
])

/** How a person keeps their Sessions: names, pins, archives and deletes. */
export const LISTING_COMMANDS = new Set<Command["type"]>([
  "rename_session",
  "pin_session",
  "archive_session",
  "delete_session",
  "archive_project",
  "delete_project",
  "read_session",
  "fork_session",
  "clone_session",
  "export_session",
])

export const PROJECT_COMMANDS = new Set<Command["type"]>([
  "find_files",
  "list_project_skills",
  "list_project_agents",
  "list_folders",
  "project_branch",
])

export const SOURCE_CONTROL_COMMANDS = new Set<Command["type"]>([
  "read_changes",
  "read_file_diff",
  "stage_files",
  "unstage_files",
  "discard_files",
  "commit_changes",
  "create_worktree",
  "read_base_branch",
  "set_base_branch",
  "read_finish_report",
  "merge_worktree",
  "list_branches",
  "checkout_branch",
])
