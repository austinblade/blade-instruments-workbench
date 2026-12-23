import type { ModelProvider } from "@workbench/host-api"
import type { HostClient, LinkStatus } from "@workbench/host-client"
import { afterEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"

import { HostProvider } from "@/modules/connection"

import { SettingsProvider, useOpenSettings } from "./settings"

/*
 * Settings' edge states: what it says when the Host refuses, fails without
 * a reason, or can't be reached, and where focus goes as it closes.
 */

const PROVIDERS: ModelProvider[] = [
  {
    id: "anthropic",
    name: "Anthropic",
    methods: ["api_key"],
    popular: true,
    account: { method: "api_key" },
  },
  {
    id: "openai",
    name: "OpenAI",
    methods: ["api_key"],
    popular: true,
    account: null,
  },
]

/** A Host that answers as `answers` say, `status` reachable or not. */
function stubHost(status: LinkStatus, answers: Record<string, unknown> = {}) {
  return {
    status,
    sessions: [],
    providers: PROVIDERS,
    signIns: {},
    subscribe: () => () => {},
    listModels: () => new Promise(() => {}),
    ...answers,
  } as unknown as HostClient
}

function Opener() {
  const open = useOpenSettings()
  return <button onClick={() => open("accounts")}>Open</button>
}

async function openAccounts(host: HostClient) {
  const screen = await render(
    <HostProvider client={host}>
      <SettingsProvider>
        <Opener />
      </SettingsProvider>
    </HostProvider>
  )
  await userEvent.click(screen.getByRole("button", { name: "Open" }))
  return screen
}

afterEach(() => window.localStorage.removeItem("workbench:theme"))

test("a sign-in refused with no reason still says so", async () => {
  await openAccounts(
    stubHost("open", { signIn: () => Promise.reject(new Error("")) })
  )
  const row = page.getByRole("listitem").filter({ hasText: "OpenAI" })
  await userEvent.click(row.getByRole("button", { name: "API key" }))
  const key = page.getByLabelText("API key", { exact: true })
  await userEvent.fill(key, "sk-$bad")
  await userEvent.click(page.getByRole("button", { name: "Save" }))
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent(
      "Couldn’t sign in to OpenAI. Check the key and try again."
    )
  await expect.element(key).toHaveAttribute("aria-invalid", "true")
  await expect.element(key).toHaveAccessibleDescription(/Couldn’t sign in/)
})

test("a failed sign-out says so on its row", async () => {
  await openAccounts(
    stubHost("open", { signOut: () => Promise.reject(new Error("")) })
  )
  await userEvent.click(page.getByRole("button", { name: "Sign out" }))
  await expect
    .element(
      page
        .getByRole("listitem")
        .filter({ hasText: "Anthropic" })
        .getByRole("alert")
    )
    .toHaveTextContent("Couldn’t sign out. Try again.")
})

test("without the Host, a sign-in can't be saved, and says why", async () => {
  await openAccounts(stubHost("lost"))
  const row = page.getByRole("listitem").filter({ hasText: "OpenAI" })
  await userEvent.click(row.getByRole("button", { name: "API key" }))
  await userEvent.fill(page.getByLabelText("API key", { exact: true }), "sk")
  await expect
    .element(page.getByText("Can’t reach the Host. Try again once it’s back."))
    .toBeVisible()
  await expect
    .element(page.getByRole("button", { name: "Save" }))
    .toBeDisabled()
})

test("closing Settings puts focus back where it opened from", async () => {
  const screen = await openAccounts(stubHost("open"))
  await expect.element(page.getByRole("dialog")).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument()
  await expect
    .poll(() => document.activeElement?.textContent)
    .toBe(screen.getByRole("button", { name: "Open" }).element().textContent)
})

test("a search that leaves the open section out opens the first it finds", async () => {
  await openAccounts(stubHost("open"))
  await userEvent.fill(page.getByRole("searchbox"), "dark")
  await expect
    .element(page.getByRole("dialog"))
    .toHaveAttribute("data-settings", "appearance")
  await userEvent.fill(page.getByRole("searchbox"), "openai")
  await expect
    .element(page.getByRole("dialog"))
    .toHaveAttribute("data-settings", "accounts")
})

test("each provider in Accounts wears its mark", async () => {
  await openAccounts(stubHost("open"))
  for (const id of ["anthropic", "openai"])
    await expect
      .poll(() =>
        document.querySelector(`[data-provider="${id}"] [data-mark="logo"]`)
      )
      .not.toBeNull()
})
