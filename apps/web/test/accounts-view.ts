import { page, userEvent } from "vitest/browser"

/*
 * Accounts in Settings as a `@web` Scenario reads it, beyond opening it
 * (workbench-driver.tsx): each group's Model Providers, what a row says
 * and offers, and the sign-in dialogs.
 */
export class AccountsView {
  /** The Model Providers a group of Accounts lists, in order. */
  providersIn(group: "signed-in" | "popular" | "found") {
    return [
      ...document.querySelectorAll(
        `[data-accounts-group=${group}] [data-provider-name]`
      ),
    ].map((row) => row.getAttribute("data-provider-name"))
  }

  /** What a Model Provider's row in Accounts says, and the buttons it has. */
  providerRow(name: string) {
    const row = document.querySelector(
      `[data-accounts] [data-provider-name="${name}"]`
    )
    return (
      row && {
        says: row.querySelector("[data-provider-says]")?.textContent?.trim(),
        buttons: [...row.querySelectorAll("button")].map((b) =>
          b.textContent?.trim()
        ),
      }
    )
  }

  /** Whether `first`'s group comes before `then`'s in Accounts. */
  groupBefore(first: string, then: string) {
    const a = document.querySelector(`[data-accounts-group=${first}]`)
    const b = document.querySelector(`[data-accounts-group=${then}]`)
    if (!a || !b) return false
    return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) > 0
  }

  /** Look past the popular providers for one by name. */
  async findProvider(name: string) {
    await userEvent.click(
      page.getByRole("button", { name: /^Find another provider/ })
    )
    await userEvent.fill(
      page.getByRole("searchbox", { name: "Find a provider" }),
      name
    )
  }

  /** Press a Model Provider's button in Accounts: its key's, or "Sign in". */
  async pressFor(provider: string, button: "API key" | "Token" | "Sign in") {
    const row = page.getByRole("listitem").filter({
      has: page.getByText(provider, { exact: true }),
    })
    await userEvent.click(row.getByRole("button", { name: button }))
  }

  /** The open sign-in dialog's title, if one is open. */
  get signInTitle() {
    return document
      .querySelector("[data-sign-in] [data-slot=dialog-title]")
      ?.textContent?.trim()
  }

  /** Paste a code from the provider's page into the browser sign-in. */
  async pasteCode(code: string) {
    await userEvent.click(
      page.getByRole("button", {
        name: "It didn’t open, or asked for a code",
      })
    )
    await userEvent.fill(
      page.getByRole("textbox", { name: "Paste the code" }),
      code
    )
    await userEvent.click(page.getByRole("button", { name: "Continue" }))
  }

  /** Paste a key into the open key dialog, under its name, and save it. */
  async pasteKey(name: string, key: string) {
    await userEvent.fill(page.getByLabelText(name, { exact: true }), key)
    await userEvent.click(page.getByRole("button", { name: "Save" }))
  }

  /** The device code the sign-in dialog shows, and where it says to enter it. */
  get deviceCode() {
    const shown = document.querySelector("[data-sign-in] [data-device-code]")
    return (
      shown && {
        code: shown.textContent?.trim(),
        site: shown.getAttribute("data-site"),
      }
    )
  }
}
