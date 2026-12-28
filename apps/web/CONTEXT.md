# Workbench

The window the person works in, a Client of the Host.

## Language

**Workbench**:
The window body: the Rail on the left, the Document in the middle and the
Canvas on the right. Also the product's name.
_Avoid_: layout, frame, shell

**Rail**:
The left side: Sessions grouped by Project, and the Views that open as
Documents. A Worktree's Sessions sit inside its repository's Project,
after the Project's own, in a group named by the Worktree's branch.
_Avoid_: sidebar, nav

**Document**:
The one thing open in the middle, usually a Session's conversation. The
Canvas's Tabs follow it.
_Avoid_: page, editor, chat

**Transcript**:
A Session's Conversation as its Document draws it: my Prompts as I typed
them (marked **Steered** if they steered a Run), the Agent's Thinking,
folded once it goes on, its Messages as markdown, and its Tool Calls, and
whether the Run has settled or was stopped. Reading, searching and running
in a row fold into a **Run of Tool Calls**, one line that counts them; a
change to a file stands alone, as its diff. It follows the newest unless
a person scrolls up to read back; **Latest** takes them down again.
_Avoid_: chat log, thread

**Prose**:
Markdown set as a document, in the `.doc` styles: document-sized headings,
a ruled measure. What the Viewer's Preview shows; a Transcript sets its
markdown a size smaller.
_Avoid_: rich text, preview styles

**Composer**:
Where a person writes a Prompt, at the foot of a Session's Document,
attaches to it by paste, drop or +, and chooses the Session's Model and
Thinking Level. Its usage readout, below it, shows the Session's Usage.
_Avoid_: input, chat box

**Mention**:
A Project File named in a Prompt as `@` and its path, at the start of a
word. Typing `@` lists the Project's files to choose from; the Agent reads
the file itself, when it needs to. The Prompt shows it standing out.
_Avoid_: tag, reference, link

**Session menu**:
The `⋯` menu in a Session Document's footer strip, opposite the Usage
readout: Rename, Forks (parent and child Sessions), Clone, and Export as
HTML.
_Avoid_: chat menu, overflow menu

**Search palette**:
The `⌘K` dialog opened from anywhere in the Workbench or the Rail's Search
button. It searches active and archived Sessions, Projects, and Workbench
actions, and runs or opens the chosen item from the keyboard.
_Avoid_: command palette, quick switcher, spotlight

**View**:
A named body the Workbench can show in the Rail or the Canvas: the Changes,
the Viewer, a terminal, a Session's Subagents (the **Subagents View**,
each Delegation's Subagents, each opening its own Session, under the
totals of their Usage; a Subagent's Question is answered in its row).
_Avoid_: panel, widget, pane

**Canvas**:
The right side, with its Tabs. The Agent opens Views here through Agent
Tools.
_Avoid_: aside, inspector, right panel

**Tab**:
A View open in the Canvas. Tabs belong to the Document. A file the Viewer
shows has a Tab of its own, named after the file.
_Avoid_: pane, window

**Settings**:
The modal with the Workbench's preferences, a section at a time: General,
Accounts, Appearance, Skills, Extensions. It opens over the Document from
the Rail's foot, at General unless told otherwise, and the Document stays
as it was.
_Avoid_: preferences page, config

**Set up page**:
What every Document shows while the Host has no Account: a way into
Settings, and nothing else. The Rail stays as it is.
_Avoid_: onboarding, welcome screen, login page
