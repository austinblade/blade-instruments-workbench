// The use cases. Each takes its ports as arguments, so a test passes fakes
// and apps/host passes adapters. Phase 1 placeholder.
import { layer } from "../domain/index.ts"

export const layers = [layer, "application"] as const
