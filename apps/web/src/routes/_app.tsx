import { Outlet, createFileRoute } from "@tanstack/react-router"

import { HostProvider } from "@/modules/connection"
import { NewSessionProvider, SessionsRail } from "@/modules/sessions"
import { SetUpGate, SettingsProvider } from "@/modules/settings"
import { WorkbenchFrame } from "@/modules/workbench"

// The Workbench's frame, in a pathless layout so the root stays bare: a
// Client of the Host that served it, its Rail, and the Document.
export const Route = createFileRoute("/_app")({
  component: () => (
    <HostProvider>
      <NewSessionProvider>
        <SettingsProvider>
          <WorkbenchFrame rail={<SessionsRail />}>
            <SetUpGate>
              <Outlet />
            </SetUpGate>
          </WorkbenchFrame>
        </SettingsProvider>
      </NewSessionProvider>
    </HostProvider>
  ),
})
