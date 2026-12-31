import type { ModelProvider } from "@workbench/host-api"

/** What a provider calls the key it takes: an API key, unless it says. */
export const keyOf = ({ keyName }: ModelProvider) => keyName ?? "API key"

/** "a token", "an API key". */
export const aKey = (provider: ModelProvider) => {
  const key = keyOf(provider)
  return `${/^[aeiou]/i.test(key) ? "an" : "a"} ${key}`
}

/** "Token", "API key". */
export const capitalized = (words: string) =>
  `${words[0]!.toUpperCase()}${words.slice(1)}`
