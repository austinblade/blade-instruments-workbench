// The use cases. Each takes its ports as arguments, so a test passes fakes
// and apps/host passes adapters.
export {
  UnknownSignIn,
  createAccounts,
  type Accounts,
  type AccountsOptions,
  type SignInFollower,
} from "./accounts.ts"
export type { ModelProviders } from "./ports/index.ts"
