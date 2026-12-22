import { z } from "zod"

import { SessionId } from "./events.ts"

/*
 * Extensions over the Host API (adr/0009): listing and toggling Extensions
 * per Project, routing Web Part requests to Host Parts, and pushing
 * view_opened / extension_event messages to Clients.
 */

export const ExtensionViewInfo = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
})
export type ExtensionViewInfo = z.infer<typeof ExtensionViewInfo>

export const ExtensionInfo = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  enabled: z.boolean(),
  enabledByDefault: z.boolean(),
  views: z.array(ExtensionViewInfo),
  tools: z.array(z.string()),
})
export type ExtensionInfo = z.infer<typeof ExtensionInfo>

export const ExtensionCommands = [
  z.object({
    type: z.literal("list_extensions"),
    project: z.string().min(1),
  }),
  z.object({
    type: z.literal("set_extension_enabled"),
    project: z.string().min(1),
    extensionId: z.string().min(1),
    enabled: z.boolean(),
  }),
  z.object({
    type: z.literal("extension_request"),
    sessionId: SessionId,
    extensionId: z.string().min(1),
    action: z.string().min(1),
    payload: z.unknown().optional(),
  }),
] as const

export const ExtensionResults = {
  list_extensions: z.object({ extensions: z.array(ExtensionInfo) }),
  set_extension_enabled: z.object({ extensions: z.array(ExtensionInfo) }),
  extension_request: z.object({ result: z.unknown() }),
} as const

export const ExtensionMessages = [
  z.object({
    type: z.literal("view_opened"),
    sessionId: SessionId,
    extensionId: z.string().min(1),
    viewId: z.string().min(1),
    payload: z.unknown().optional(),
  }),
  z.object({
    type: z.literal("extension_event"),
    sessionId: SessionId,
    extensionId: z.string().min(1),
    event: z.string().min(1),
    payload: z.unknown().optional(),
  }),
  z.object({
    type: z.literal("extensions_changed"),
    project: z.string().min(1),
    extensions: z.array(ExtensionInfo),
  }),
] as const
