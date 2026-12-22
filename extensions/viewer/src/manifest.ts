import type { ExtensionManifest } from "@workbench/extension-api"

export const VIEWER_EXTENSION_ID = "viewer"
export const VIEWER_VIEW_ID = "viewer"
export const OPEN_VIEWER_TOOL = "open_viewer"

export const viewerManifest: ExtensionManifest = {
  id: VIEWER_EXTENSION_ID,
  name: "Viewer",
  description:
    "Render a Session's markdown and HTML files live in the Canvas, and let the Agent open them beside the conversation.",
  enabledByDefault: true,
  views: [{ id: VIEWER_VIEW_ID, label: "Viewer" }],
  tools: [
    {
      name: OPEN_VIEWER_TOOL,
      label: "Open Viewer",
      description:
        "Open a markdown or HTML file from the Project or this Session's Artifacts directory in the Viewer beside the conversation.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description:
              "Path to a .md, .markdown, .html, or .htm file inside the Project (relative or absolute) or inside this Session's Artifacts directory.",
          },
        },
        required: ["path"],
      },
    },
  ],
}
