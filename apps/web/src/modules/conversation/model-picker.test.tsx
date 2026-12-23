import type { Model } from "@workbench/host-api"
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

import { ModelPicker } from "./model-picker"

const OPUS: Model = {
  providerId: "anthropic",
  id: "claude-opus",
  name: "Claude Opus",
  thinking: ["off", "low", "high"],
  images: true,
}

test("the trigger's tooltip names what its label names: the Model and its thinking", async () => {
  const screen = await render(
    <ModelPicker
      current={{
        providerId: "anthropic",
        modelId: "claude-opus",
        thinking: "high",
      }}
      models={[OPUS]}
      providerName={() => "Anthropic"}
      choose={() => {}}
      isDefault={false}
      saveDefault={async () => {}}
      thinking={{ level: "high", levels: OPUS.thinking, choose: () => {} }}
    />
  )
  const trigger = screen.getByRole("button", {
    name: "Model: Claude Opus, thinking high",
  })
  await expect
    .element(trigger)
    .toHaveAttribute("title", "Model: Claude Opus, thinking high")
})
