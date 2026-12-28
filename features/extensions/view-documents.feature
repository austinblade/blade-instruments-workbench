Feature: View documents
  The Viewer Extension renders a Session's markdown and HTML files in the
  Canvas, live as the Agent rewrites them, and lets the Agent open them there.

  Rule: The Viewer serves only markdown and HTML inside the Session's Project or Artifacts

    @host
    Scenario: The Agent opens a Project markdown file in the Viewer
      Given a Session in "~/dev/tally" with a file "docs/notes.md" containing "Hello Viewer"
      When the Session's Agent calls "open_viewer" with path "docs/notes.md"
      Then the Session emits a view opened event for "viewer" with "docs/notes.md"
      And the Viewer reads "docs/notes.md" as markdown containing "Hello Viewer"

    @host
    Scenario: The Agent can open a file in the Session's Artifacts directory
      Given a Session in "~/dev/tally" with an artifact "summary.html" containing "<h1>Done</h1>"
      When the Session's Agent calls "open_viewer" with that artifact path
      Then the Viewer reads that artifact as html containing "<h1>Done</h1>"

    @host
    Scenario: Paths outside the Project or Artifacts, .git, and unsupported types are refused
      Given a Session in "~/dev/tally"
      When the Viewer is asked to read "../secret.md"
      Then the Viewer refuses the request for "../secret.md"
      When the Viewer is asked to read ".git/config"
      Then the Viewer refuses the request for ".git/config"
      When the Viewer is asked to read "src/index.ts"
      Then the Viewer refuses the request for "src/index.ts"

    @host
    Scenario: Rewriting an open file updates the Viewer
      Given a Session in "~/dev/tally" with a file "docs/notes.md" containing "Draft 1"
      And a Client is watching "docs/notes.md" in the Viewer
      When "docs/notes.md" is rewritten to "Draft 2"
      Then the Viewer notifies the Client that "docs/notes.md" changed

  Rule: The Canvas renders markdown and sandboxed HTML, switches to Source, and follows updates

    @web
    Scenario: Opening a markdown file from the Agent opens its Tab and renders it
      Given a Session in "~/dev/tally" with the "viewer" Extension Enabled
      When the Agent opens "docs/notes.md" in the Viewer
      Then the Canvas is open on the "notes.md" Tab
      And the Viewer shows rendered markdown for "docs/notes.md"
      And the Viewer sets "Hello Viewer" as a Prose heading

    @web
    Scenario: Switching between Preview and Source toggles the document view
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When I switch the Viewer to "Source"
      Then the Viewer shows the raw source of "docs/notes.md"
      When I switch the Viewer to "Preview"
      Then the Viewer shows rendered markdown for "docs/notes.md"

    @web
    Scenario: An HTML document renders in a sandboxed iframe
      Given a Session in "~/dev/tally" with the "viewer" Extension Enabled
      When the Agent opens "report.html" in the Viewer
      Then the Viewer renders "report.html" in a sandboxed frame

    @web
    Scenario: Live edits refresh the open Viewer document
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When "docs/notes.md" changes on the Host to "Updated content"
      Then the Viewer shows "Updated content"

    @web
    Scenario: When the Viewer Extension is disabled, the Canvas does not offer a Viewer Tab
      Given a Session in "~/dev/tally" with the "viewer" Extension disabled
      Then the Canvas does not offer a "Viewer" View

  Rule: Each open document has its own Tab, named after its file

    @web
    Scenario: Opening a second document adds a Tab and keeps the first
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When the Agent opens "report.html" in the Viewer
      Then the Canvas is open on the "report.html" Tab
      And the Canvas Tabs are "notes.md" and "report.html"

    @web
    Scenario: Opening a document that is already open shows its Tab
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When the Agent opens "report.html" in the Viewer
      And the Agent opens "docs/notes.md" in the Viewer
      Then the Canvas is open on the "notes.md" Tab
      And the Canvas Tabs are "notes.md" and "report.html"

    @web
    Scenario: Files with one name add their folders
      Given a Session in "~/dev/tally" with "web/CONTEXT.md" open in the Viewer
      Then the Canvas is open on the "CONTEXT.md" Tab
      When the Agent opens "sessions/CONTEXT.md" in the Viewer
      Then the Canvas Tabs are "CONTEXT.md web" and "CONTEXT.md sessions"

    @web
    Scenario: A document's Tab has the symbol for its type
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When the Agent opens "report.html" in the Viewer
      Then the "notes.md" Tab has the "markdown" symbol
      And the "report.html" Tab has the "html" symbol

    @web
    Scenario: The first document takes the empty Viewer's place
      Given a Session in "~/dev/tally" with the "viewer" Extension Enabled
      And the Canvas is open with Tab "Viewer"
      When the Agent opens "docs/notes.md" in the Viewer
      Then the Canvas is open on the "notes.md" Tab
      And the only Canvas Tab is "notes.md"

    @web
    Scenario: Closing a Tab closes only its document
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When the Agent opens "report.html" in the Viewer
      Then the Canvas is open on the "report.html" Tab
      When I close the Canvas Tab "report.html"
      Then the only Canvas Tab is "notes.md"
      And the Viewer shows rendered markdown for "docs/notes.md"

    @web
    Scenario: Closing a Tab asks before it discards edits that aren't saved
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When I switch the Viewer to "Source"
      And I replace Source with "My draft" just as "docs/notes.md" changes on disk to "Agent's update"
      Then the Viewer keeps "My draft" and shows a save conflict
      When I close the Canvas Tab "notes.md" but keep my edits
      Then the only Canvas Tab is "notes.md"
      And Source still holds "My draft"
      When I close the Canvas Tab "notes.md" and discard my edits
      Then the Canvas shows the empty state

    @web
    Scenario: Reloading the Workbench brings back the open documents
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When the Agent opens "report.html" in the Viewer
      Then the Viewer renders "report.html" in a sandboxed frame
      When the Workbench reloads
      Then the Canvas is open on the "report.html" Tab
      And the Canvas Tabs are "notes.md" and "report.html"
      And the sandboxed Preview contains "<h1>Report</h1>"

  Rule: The rendered Markdown and numbered Source are always editable and share one autosaved draft

    @web
    Scenario: Editing a rendered heading saves Markdown and updates Source
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When I replace the rendered heading with "Edited in Preview"
      And I switch the Viewer to "Source"
      Then the Source editor shows "## Edited in Preview" with line numbers and highlighting
      And the Host reads "docs/notes.md" as "## Edited in Preview"

    @web
    Scenario: Editing HTML Source saves and refreshes the sandboxed Preview
      Given a Session in "~/dev/tally" with the "viewer" Extension Enabled
      When the Agent opens "report.html" in the Viewer
      And I switch the Viewer to "Source"
      And I replace Source with "<h1>Updated</h1>"
      Then the Host reads "report.html" as "<h1>Updated</h1>"
      When I switch the Viewer to "Preview"
      Then the sandboxed Preview contains "<h1>Updated</h1>"

  Rule: Autosave never replaces a newer disk version with an older draft

    @web
    Scenario: A disk update pauses autosave and preserves my draft
      Given a Session in "~/dev/tally" with "docs/notes.md" open in the Viewer
      When I switch the Viewer to "Source"
      And I replace Source with "My draft" just as "docs/notes.md" changes on disk to "Agent's update"
      Then the Viewer keeps "My draft" and shows a save conflict
      And the Host reads "docs/notes.md" as "Agent's update"
