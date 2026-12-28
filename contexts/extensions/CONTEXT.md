# Extensions

Optional capability that the workbench can turn on per Project.

## Language

**Extension**:
One unit of optional capability, in `extensions/<id>/`, that reaches the
workbench only through the Extension API (adr/0009).
_Avoid_: plugin, add-on, gui, panel, pi extension

**Manifest**:
What an Extension declares about itself as data: its id, name, Views,
Agent Tools, and whether it is on by default.
_Avoid_: config, package.json

**Agent Tool**:
A tool an Extension gives the Agent, declared as data, so the Agent can
show the person things (open a View, write a canvas).
_Avoid_: workbench tool, command

**Host Part**:
The half of an Extension that runs in the Host. It acts on its Agent
Tools' calls and keeps its documents.
_Avoid_: server, backend

**Web Part**:
The half of an Extension that runs in the Workbench: its Views.
_Avoid_: client, gui, frontend

**Enabled**:
On for a Project, per its Project Settings. A Session gets the Agent Tools
of the Extensions Enabled when it opens.
_Avoid_: installed, active, toggled

**Extension Setting**:
A choice an Extension's Manifest offers each Project, such as a folder
inside it, drawn in Settings and kept by the Host per Project.
_Avoid_: option, preference, config

**Viewer**:
The Extension that shows a Session's Markdown and HTML in the Canvas,
each in its own Tab, with a Preview and a Source view.
_Avoid_: previews extension

**Artifacts**:
Documents kept outside the Project in a folder belonging to one Session,
under the Host's State Dir. The Viewer accepts files from that folder or
from the Session's Project, not from another Session's Artifacts.

**Browser**:
The Extension that shows a web page in the Canvas, which the person and
the Agent both use. Desktop lends the page; a plain browser can't.
_Avoid_: web view, preview, browser extension

**Page**:
The web page a Session has open in its Browser. Each Session has at most
one, and it goes on while another Session is on screen.
_Avoid_: tab, site, window

**Control**:
Something on a Page that can be used, such as a button or a field, by the
number the Agent was given when it read the Page.
_Avoid_: element (what the person picks), node, ref

**Design Board**:
The Extension where the Agent designs screens as Artboards in the Canvas,
for the person to pan, zoom, present, tweak and comment on.
_Avoid_: design extension, mockups

**Design**:
A named set of Artboards and their Design Comments: a document of the
Project, kept in its Design Folder, that any of its Sessions can open.
_Avoid_: board (the View), mockup, canvas

**Current Design**:
The Design a Session has open on its Design Board. Each Session has at
most one; the Agent's first create makes one.

**Design Folder**:
Where a Project keeps its Designs: `.agents/designs` unless the Project
chooses another folder inside it.

**Artboard**:
One whole HTML document in a Design, drawn at its own size in a
sandboxed frame.
_Avoid_: frame, screen, page

**Tweak**:
A control an Artboard declares (a colour, a choice, a toggle, a number,
some text) that the person changes without a turn. The page reads it as
`--tweak-<key>` and `window.designTweaks`.
_Avoid_: knob, variable, setting

**Design Comment**:
A note pinned on an element of an Artboard, with a thread of replies,
that can be sent to the Agent and resolved. Only the Design Board's: a
comment anywhere else in the Workbench is another term.
_Avoid_: comment (alone), annotation, pin

**Design History**:
A Design's steps, each one person's change or one Agent turn, kept in the
Host's State Dir so they can be undone, redone and restored.
_Avoid_: versions, revisions
