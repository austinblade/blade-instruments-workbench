# Desktop

The Electron app around the Workbench (adr/0002).

## Language

**Desktop**:
The Electron app. It starts or adopts a local Host, keeps the Connections
and opens windows. As a Client of its Host, it notifies the person when a
Session asks a Question or finishes, unless one of its windows is in
front, and counts the Sessions waiting on them on the Dock's badge. It
never runs a Session.
_Avoid_: shell (in names), main, app

**Connection**:
A Host that Desktop can open windows on: the local Host, or a remote Host
by its address and Pairing.
_Avoid_: server, remote, account

**Desktop Bridge**:
The native abilities Desktop lends the Workbench through its preload: the
browser view, pickers, and its Update. A browser has none. Notifications and the badge
are Desktop's own, not lent.
_Avoid_: IPC, native API, preload (the mechanism)

**Adopt**:
Desktop opening its windows on a local Host that is already running, found
by its Host Record, instead of starting one. Only a Host whose pid is alive,
whose health check answers with that pid, and whose Version is Desktop's
own is adopted; any other is stopped and replaced (adr/0001).
_Avoid_: attach (a Client's word), reuse, connect

**Update**:
A newer version of Desktop, found on its feed (GitHub Releases), fetched in
the background, and installed only when the person chooses Restart to
update in Settings; never while a Session's Agent works or waits on them.
Opening again as the new version, Desktop replaces the Host of the old
Version, and the Sessions it kept reopen.
_Avoid_: upgrade, patch, release (the published thing, not Desktop's)
