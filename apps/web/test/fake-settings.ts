import type { Command } from "@workbench/host-api"

import type { FakeModels } from "./fake-models"

/**
 * What the FakeHost keeps for every Client: its Default Model (with the
 * Models there are, from FakeModels), Suggest a next Prompt, and Name
 * Sessions automatically.
 */
export class FakeSettings {
  /** Whether it asks for a Suggested Prompt when a Run settles. */
  suggesting = true
  /** Whether it gives a Session a Title when a Run settles. */
  naming = true
  private readonly models: FakeModels

  constructor(models: FakeModels) {
    this.models = models
  }

  run(command: Command) {
    switch (command.type) {
      case "list_models":
        return { models: this.models.available, default: this.models.default }
      case "save_default_model":
        this.models.default = command.model
        return {}
      case "read_suggesting":
        return { on: this.suggesting }
      case "set_suggesting":
        this.suggesting = command.on
        return {}
      case "read_naming":
        return { on: this.naming }
      case "set_naming":
        this.naming = command.on
        return {}
    }
  }
}
