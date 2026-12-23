import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

import { Prompt } from "./prompt"

test("a Prompt with a long unbroken word wraps inside its column", async () => {
  const word = "https://example.com/" + "a".repeat(200)
  const screen = await render(
    <div data-column className="w-80">
      <Prompt sessionId="s1" text={`Please check ${word}`} />
    </div>
  )
  await expect.element(screen.getByText(/Please check/)).toBeVisible()
  const column = screen.container
    .querySelector("[data-column]")!
    .getBoundingClientRect()
  const box = screen.container
    .querySelector("[data-prompt-text]")!
    .parentElement!.getBoundingClientRect()
  expect(box.left).toBeGreaterThanOrEqual(column.left)
  expect(box.right).toBeLessThanOrEqual(column.right)
})

test("a fork the Host refuses says why under the Prompt", async () => {
  const refused = () => Promise.reject(new Error("Wait for the Run to finish"))
  const screen = await render(
    <Prompt
      sessionId="s1"
      text="Second"
      actions={{
        working: false,
        onEdit: refused,
        onRetry: refused,
        onFork: refused,
      }}
    />
  )
  await screen.getByRole("button", { name: "Fork from here" }).click()
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("Couldn't fork: Wait for the Run to finish")
})
