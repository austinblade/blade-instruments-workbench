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
