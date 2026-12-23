import type { ConversationItem, Report } from "@workbench/host-api"
import {
  ChevronRightIcon,
  EllipsisIcon,
  GitBranchIcon,
  MessageSquareIcon,
} from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { partialText } from "@/modules/subagents"

import { Markdown } from "./markdown"

type ReportsItem = Extract<ConversationItem, { kind: "reports" }>

/**
 * The Prompt a Delegation's Reports came back in, as a card rather than a
 * Prompt of mine: a section per Subagent with its Agent, its Brief and the
 * start of its Report, which opens in full. A partial one says why. Show
 * as sent shows the Prompt's text, as the Agent read it.
 */
export function ReportsCard({ item }: { item: ReportsItem }) {
  const [asSent, setAsSent] = useState(item.reports.length === 0)
  const count = item.reports.length
  const partial = item.reports.filter((r) => r.partial).length
  return (
    <section
      data-item="reports"
      data-reports-card={item.delegationId}
      aria-label={
        count === 1 ? "1 Subagent reported" : `${count} Subagents reported`
      }
      className={cn(
        "border border-l-celadon",
        partial > 0 && "border-l-vermilion"
      )}
    >
      <header className="flex items-center gap-2 border-b bg-paper-well py-1 pr-1 pl-3 text-small">
        <MessageSquareIcon aria-hidden className="size-4 shrink-0" />
        <span className="font-medium">
          {count === 1 ? "1 Subagent reported" : `${count} Subagents reported`}
        </span>
        <span className="flex-1 truncate text-muted-foreground">
          {partial > 0 && `· ${partial} partial `}· sent to the Agent as one
          Prompt
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More">
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setAsSent(!asSent)}>
              {asSent ? "Show the Reports" : "Show as sent"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {asSent ? (
        <pre
          data-as-sent
          className="px-3 py-2 font-mono text-small whitespace-pre-wrap text-muted-foreground"
        >
          {item.text}
        </pre>
      ) : (
        <ul className="flex flex-col">
          {item.reports.map((report) => (
            <ReportSection key={report.sessionId} report={report} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** One Subagent's Report: its start, until I open it. */
function ReportSection({ report }: { report: Report }) {
  const [open, setOpen] = useState(false)
  const text = report.text?.trim()
  return (
    <li
      data-report={report.agent}
      data-partial={report.partial}
      data-open={open || undefined}
      className="border-t px-3 py-2 first:border-t-0"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full min-w-0 flex-wrap items-center gap-x-2 text-left text-small sm:flex-nowrap"
      >
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "size-3 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90"
          )}
        />
        <span
          title={report.agent}
          className="w-28 shrink-0 truncate font-mono text-muted-foreground"
        >
          {report.agent}
        </span>
        <span
          data-brief
          className="min-w-0 flex-1 truncate text-muted-foreground"
        >
          {report.brief}
        </span>
        {report.partial && (
          <span
            data-partial-text
            className="order-last ml-6 border border-vermilion px-1 font-mono text-vermilion sm:order-none sm:ml-0 sm:shrink-0"
          >
            {partialText(report.partial)}
          </span>
        )}
      </button>
      <div
        data-report-text
        className={cn(
          "mt-1 ml-6",
          text && !open && "line-clamp-2 wrap-anywhere"
        )}
      >
        {!text ? (
          <span className="text-muted-foreground">It wrote nothing.</span>
        ) : open ? (
          <Markdown text={text} />
        ) : (
          plainText(text)
        )}
      </div>
      {report.branch && (
        <div className="mt-2 ml-6 flex items-center gap-2 text-small text-muted-foreground">
          <span
            title={report.branch}
            className="flex min-w-0 items-center gap-1 border px-1 font-mono"
          >
            <GitBranchIcon aria-hidden className="size-3 shrink-0" />
            <span className="truncate">{report.branch}</span>
          </span>
          <span className="shrink-0">Changes on its own Worktree</span>
        </div>
      )}
    </li>
  )
}

/**
 * A Report's Markdown as one run of plain text, for its two-line start:
 * a clamp only holds over a single block.
 */
const plainText = (markdown: string) =>
  markdown
    .replace(/```[^\n]*\n?/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
