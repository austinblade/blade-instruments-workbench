// The Host API client: attach, catch up, reconnect (adr/0001). It reaches
// a Host through a Transport: a WebSocket, or a Host in the same process.
export { Attachment } from "./attachment.ts"
export {
  HostClient,
  type HostClientOptions,
  type LinkStatus,
} from "./client.ts"
export {
  inMemoryTransport,
  webSocketTransport,
  type InMemoryTransport,
  type Link,
  type LinkHandlers,
  type Transport,
} from "./transport.ts"
