import { expect } from "vitest"
import { page, userEvent } from "vitest/browser"

import type { Steps } from "../features"
import { world } from "../world"

const poll = <T>(read: () => T) => expect.poll(read, { timeout: 3000 })
const REPO = "~/dev/tally"
const PLAIN = "~/dev/notes"

/** The header's Finish, or the clean state's `Finish → <base>`. */
const isFinish = (text: string | null) =>
  /^Finish(?: → .+)?$/.test(text?.trim() ?? "")

const section = (name: "Staged" | "Unstaged") =>
  document.querySelector(`section[aria-label="${name}"]`)

const clickEl = (el: Element) => userEvent.click(page.elementLocator(el))

const fillEl = async (el: Element, value: string) => {
  const loc = page.elementLocator(el)
  await userEvent.clear(loc)
  await userEvent.fill(loc, value)
}

async function openSession(id: string) {
  const { client, workbench } = world()
  await workbench.start(client, `/sessions/${id}`)
  await poll(() => workbench.sessionOpen).toBe(true)
}

async function submitCommit(message: string) {
  const box = document.querySelector('textarea[aria-label="Commit message"]')!
  await fillEl(box, message)
  await clickEl(
    document.querySelector('form[aria-label="Commit"] button[type="submit"]')!
  )
}

export const sourceControlSteps: Steps = (step) => {
  step(
    "a Session in a git repository with staged {string} and unstaged {string}",
    async (stagedFile: string, unstagedFile: string) => {
      const { host } = world()
      host.folders.onBranch(REPO, "wb/calm-cedar")
      host.sourceControl.setRepo(REPO, {
        branch: "wb/calm-cedar",
        worktree: true,
        staged: [{ path: stagedFile, status: "modified", staged: true }],
        unstaged: [{ path: unstagedFile, status: "untracked", staged: false }],
      })
      await openSession(host.openSession(REPO))
    }
  )

  step(
    "a Session in a clean git repository ahead of {string}",
    async (base: string) => {
      const { host } = world()
      host.folders.onBranch(REPO, "wb/calm-cedar")
      host.sourceControl.setRepo(REPO, {
        branch: "wb/calm-cedar",
        worktree: true,
        base: { branch: base, source: "local" },
        ahead: 2,
      })
      await openSession(host.openSession(REPO))
    }
  )

  step(
    "a Session in a git repository with staged {string}",
    async (stagedFile: string) => {
      const { host } = world()
      host.folders.onBranch(REPO, "wb/calm-cedar")
      host.sourceControl.setRepo(REPO, {
        branch: "wb/calm-cedar",
        worktree: true,
        staged: [{ path: stagedFile, status: "modified", staged: true }],
      })
      await openSession(host.openSession(REPO))
    }
  )

  step(
    "a git Project {string} on branch {string} with branches {string} and {string}",
    (project: string, branch: string, first: string, second: string) => {
      const { host } = world()
      host.folders.onBranch(project, branch)
      host.sourceControl.setRepo(project, {
        branch,
        branches: [first, second],
        worktree: false,
        base: { branch, source: "local" },
      })
      host.openSession(project)
    }
  )

  step(
    "a Session in a Worktree {string} ahead of Base Branch {string}",
    async (branch: string, base: string) => {
      const { host } = world()
      host.folders.onBranch(REPO, branch)
      host.sourceControl.setRepo(REPO, {
        branch,
        worktree: true,
        base: { branch: base, source: "local" },
        ahead: 2,
      })
      await openSession(host.openSession(REPO))
    }
  )

  step("I open the {string} Tab in the Canvas", async (label: string) => {
    const toggleSel =
      "button[aria-label='Show the Canvas'], button[aria-label='Hide the Canvas']"
    await poll(() => document.querySelector(toggleSel)).not.toBeNull()
    const show = document.querySelector("button[aria-label='Show the Canvas']")
    if (show) await clickEl(show)

    const addSel =
      "[data-slot=workbench-tabs][data-side=right] button[aria-label='Open a view']"
    await poll(() => document.querySelector(addSel)).not.toBeNull()
    await clickEl(document.querySelector(addSel)!)

    const findOpt = () =>
      [
        ...document.querySelectorAll(
          "[data-slot=workbench-tab-picker] :is([data-view], [data-open-view])"
        ),
      ].find((el) => el.textContent?.includes(label))
    await poll(findOpt).not.toBeUndefined()
    await clickEl(findOpt()!)
    await poll(() =>
      document.querySelector("[data-slot=workbench-tab-picker]")
    ).toBeNull()
    if (label === "Changes") {
      await poll(() =>
        document.querySelector("[data-changes-view]")
      ).not.toBeNull()
    } else if (label === "Terminal") {
      await poll(() =>
        document.querySelector("[data-terminal-view]")
      ).not.toBeNull()
    }
  })

  step("I stage {string}", async (file: string) => {
    await clickEl(document.querySelector(`button[aria-label="Stage ${file}"]`)!)
  })

  step("I unstage {string}", async (file: string) => {
    await clickEl(
      document.querySelector(`button[aria-label="Unstage ${file}"]`)!
    )
  })

  step("I discard {string}", async (file: string) => {
    await clickEl(
      document.querySelector(`button[aria-label="Discard ${file}"]`)!
    )
  })

  step(
    "I switch to a Session in a folder that is not a git repository",
    async () => {
      const { host, client, workbench } = world()
      const plainId = host.openSession(PLAIN)
      await workbench.stop()
      await workbench.start(client, `/sessions/${plainId}`)
      await poll(() =>
        document.querySelector(`[data-session="${plainId}"]`)
      ).not.toBeNull()
    }
  )

  step(
    "I commit with message {string} when the hook fails with {string}",
    async (message: string, failure: string) => {
      const repo = world().host.sourceControl.getRepo(REPO)
      if (repo) repo.nextCommitFailure = failure
      await submitCommit(message)
    }
  )

  step(
    "I commit with message {string} and the hook passes",
    async (message: string) => submitCommit(message)
  )

  step("I open New Session for {string}", async () => {
    const { client, workbench } = world()
    await workbench.start(client, "/")
    await poll(() =>
      document.querySelector('[data-tree-mode="worktree"]')
    ).not.toBeNull()
  })

  step(
    "I choose branch {string} in the tree picker and send {string}",
    async (branch: string, prompt: string) => {
      await clickEl(document.querySelector("button[data-tree-mode]")!)
      await poll(() =>
        document.querySelector('button[aria-label="Choose branch"]')
      ).not.toBeNull()
      await clickEl(
        document.querySelector('button[aria-label="Choose branch"]')!
      )
      await poll(() =>
        document.querySelector(`[data-branch-option="${branch}"]`)
      ).not.toBeNull()
      await clickEl(document.querySelector(`[data-branch-option="${branch}"]`)!)
      await fillEl(
        document.querySelector('textarea[aria-label="Prompt"]')!,
        prompt
      )
      await clickEl(document.querySelector('button[aria-label="Start"]')!)
    }
  )

  step("I turn off New worktree in the tree picker", async () => {
    await clickEl(document.querySelector("button[data-tree-mode]")!)
    await poll(() =>
      document.querySelector('button[aria-label="New worktree"]')
    ).not.toBeNull()
    await clickEl(document.querySelector('button[aria-label="New worktree"]')!)
    await userEvent.keyboard("{Escape}")
  })

  step("I send {string}", async (prompt: string) => {
    await fillEl(
      document.querySelector('textarea[aria-label="Prompt"]')!,
      prompt
    )
    await clickEl(document.querySelector('button[aria-label="Start"]')!)
  })

  step("I edit the Base Branch to {string}", async (branch: string) => {
    document.querySelector<HTMLButtonElement>("[data-base-branch]")!.click()
    await poll(() =>
      document.querySelector('input[aria-label="Base Branch"]')
    ).not.toBeNull()
    await fillEl(
      document.querySelector('input[aria-label="Base Branch"]')!,
      branch
    )
    await userEvent.keyboard("{Enter}")
  })

  step("I open the Finish dialog and merge", async () => {
    const finishBtn = [...document.querySelectorAll("button")].find((b) =>
      isFinish(b.textContent)
    )!
    await clickEl(finishBtn)
    await poll(() => document.querySelector("[role=dialog]")).not.toBeNull()
    const mergeBtn = [
      ...document.querySelectorAll("[role=dialog] button"),
    ].find((b) => b.textContent?.startsWith("Merge into"))!
    await clickEl(mergeBtn)
  })

  step(
    "I see {string} under Staged and {string} under Unstaged",
    async (stagedFile: string, unstagedFile: string) => {
      await poll(() =>
        Boolean(
          section("Staged")?.querySelector(
            `[data-changed-file="${stagedFile}"]`
          ) &&
          section("Unstaged")?.querySelector(
            `[data-changed-file="${unstagedFile}"]`
          )
        )
      ).toBe(true)
    }
  )

  step("{string} moves under Staged", async (file: string) => {
    await poll(() =>
      Boolean(section("Staged")?.querySelector(`[data-changed-file="${file}"]`))
    ).toBe(true)
  })

  step("{string} moves under Unstaged", async (file: string) => {
    await poll(() =>
      Boolean(
        section("Unstaged")?.querySelector(`[data-changed-file="${file}"]`)
      )
    ).toBe(true)
  })

  step("{string} is gone from the Changes View", async (file: string) => {
    await poll(
      () => document.querySelector(`[data-changed-file="${file}"]`) === null
    ).toBe(true)
  })

  step(
    "I see {string} and the Finish action is available",
    async (text: string) => {
      await poll(() =>
        Boolean(
          document
            .querySelector("[data-changes-view]")
            ?.textContent?.includes(text) &&
          [...document.querySelectorAll("button")].some((b) =>
            isFinish(b.textContent)
          )
        )
      ).toBe(true)
    }
  )

  step(
    "I see {string} in the Changes View and the Commit message stays {string}",
    async (errorText: string, message: string) => {
      await poll(() =>
        document
          .querySelector("[data-commit-error]")
          ?.textContent?.includes(errorText)
      ).toBe(true)
      const box = document.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Commit message"]'
      )
      expect(box?.value).toBe(message)
    }
  )

  step("the Commit succeeds and the Commit message clears", async () => {
    await poll(() => world().host.sourceControl.commits.length).toBe(1)
    await poll(() =>
      document
        .querySelector("[data-changes-view]")
        ?.textContent?.includes("Nothing uncommitted")
    ).toBe(true)
  })

  step(
    "the tree picker is set to {string} on {string}",
    (label: string, branch: string) => {
      const text =
        document.querySelector("button[data-tree-mode]")?.textContent ?? ""
      expect(text).toContain(label)
      expect(text).toContain(branch)
    }
  )

  step(
    "a Worktree is created for {string} from {string} and the Session opens in it",
    async (project: string, from: string) => {
      await poll(() => world().host.sourceControl.createdWorktrees.length).toBe(
        1
      )
      const created = world().host.sourceControl.createdWorktrees[0]!
      const resolved = project.replace(/^~(?=\/|$)/, world().host.home)
      expect(created.project).toBe(resolved)
      expect(created.from).toBe(from)
      await poll(() =>
        document.querySelector('[data-document="session"]')
      ).not.toBeNull()
      expect(world().host.openedWith[0]?.project).toBe(created.path)
    }
  )

  step(
    "no Worktree is created and the Session opens in {string}",
    async (project: string) => {
      await poll(() =>
        document.querySelector('[data-document="session"]')
      ).not.toBeNull()
      expect(world().host.sourceControl.createdWorktrees).toEqual([])
      const resolved = project.replace(/^~(?=\/|$)/, world().host.home)
      expect(world().host.openedWith[0]?.project).toBe(resolved)
    }
  )

  step("the Base Branch chip shows {string}", async (branch: string) => {
    await poll(() =>
      document
        .querySelector("[data-base-branch]")
        ?.getAttribute("data-base-branch")
    ).toBe(branch)
  })

  step(
    "the Finish dialog confirms it merged into {string}",
    async (branch: string) => {
      await poll(() =>
        document
          .querySelector("[data-finish-merged]")
          ?.textContent?.includes(`Merged into ${branch}`)
      ).toBe(true)
    }
  )
}
