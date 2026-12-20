import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

import { Placeholder } from "./placeholder"

test("the placeholder names what's missing", async () => {
  const screen = await render(
    <Placeholder title="Nothing here yet" description="Soon." />
  )
  await expect.element(screen.getByText("Nothing here yet")).toBeVisible()
})
