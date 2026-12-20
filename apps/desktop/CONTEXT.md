# Desktop

The Electron app around the Workbench (adr/0002).

## Language

**Desktop**:
The Electron app. It starts or adopts a local Host, keeps the Connections
and opens windows. It never runs a Session.
_Avoid_: shell (in names), main, app

**Connection**:
A Host that Desktop can open windows on: the local Host, or a remote Host
by its address and Pairing.
_Avoid_: server, remote, account

**Desktop Bridge**:
The native abilities Desktop lends the Workbench through its preload: the
browser view, pickers, notifications and the badge. A browser has none.
_Avoid_: IPC, native API, preload (the mechanism)
