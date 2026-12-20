# Terminals

Shells and long-running commands beside the conversation.

## Language

**Terminal**:
An interactive shell in a Project, kept by the Host, so it survives a
window closing.
_Avoid_: console, pty (the mechanism)

**Run Configuration**:
A named command a Project can start on demand, like `dev` or `test`.
_Avoid_: script, task, run (the Agent's)
