import { expect, test } from "vitest"
import { userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"

import { DeleteDialog } from "./delete-dialog"

test("a delete the Host refuses says so, and stays to try again", async () => {
  const screen = await render(
    <DeleteDialog
      deleting={{ kind: "session", name: "fix the importer", working: false }}
      onDelete={() => Promise.reject(new Error(""))}
      onClose={() => {}}
    />
  )
  await userEvent.click(screen.getByRole("button", { name: "Delete" }))
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("Couldn’t delete it. Try again.")
  await expect
    .element(screen.getByRole("button", { name: "Delete" }))
    .toBeEnabled()
})
