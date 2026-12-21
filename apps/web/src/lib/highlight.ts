import { useEffect, useSyncExternalStore } from 'react'
import {
  bundledLanguages,
  createHighlighter,
  type BundledLanguage,
  type GrammarState,
  type Highlighter,
  type ThemedToken,
} from 'shiki'
import { syntaxTheme } from './syntax-theme'

// One highlighter for every diff on the page. Loading it is async, but once a
// language is in, tokenizing is synchronous — so a diff that changes (a hunk
// accepted, whitespace toggled) re-highlights in the same render instead of
// flashing plain text for a frame.
//
// One theme, shiki's css-variables theme over the standards' `--code-*`
// variables, so a token's colour is a `var()` the page resolves: light and dark
// from the same tokens. `syntaxClass` turns it into a class.

let loading: Promise<Highlighter> | null = null
let highlighter: Highlighter | null = null
const languages = new Map<string, 'loading' | 'ready' | 'failed'>()
const listeners = new Set<() => void>()
let version = 0

function notify() {
  version++
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function load(language: string) {
  if (languages.has(language)) return
  if (!(language in bundledLanguages)) {
    languages.set(language, 'failed')
    return
  }
  languages.set(language, 'loading')
  loading ??= createHighlighter({
    themes: [syntaxTheme],
    langs: [],
  })
  loading
    .then(async (instance) => {
      await instance.loadLanguage(language as BundledLanguage)
      highlighter = instance
      languages.set(language, 'ready')
      notify()
    })
    .catch(() => {
      languages.set(language, 'failed')
      notify()
    })
}

/** The highlighter once `language` is loaded, `null` until then. */
export function useHighlighter(language: string | undefined) {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  )
  useEffect(() => {
    if (language) load(language)
  }, [language])
  return language && languages.get(language) === 'ready' ? highlighter : null
}

/** Past this, a side is shown plain: highlighting would block the render. */
const MAX_CHARS = 300_000

export function tokenize(
  instance: Highlighter,
  lines: string[],
  language: string,
  grammarState?: GrammarState,
): ThemedToken[][] | null {
  const code = lines.join('\n')
  if (code.length > MAX_CHARS) return null
  return instance.codeToTokens(code, {
    lang: language as BundledLanguage,
    theme: syntaxTheme.name!,
    grammarState,
  }).tokens
}

/**
 * Where the grammar stands after `lines` — inside a comment, a template
 * string, a JSX tag. Handed to `tokenize`, it lets a few lines be highlighted
 * as if the rest of the file were above them, without tokenizing it again.
 */
export function grammarStateAfter(instance: Highlighter, lines: string[], language: string): GrammarState | undefined {
  if (!lines.length) return undefined
  const code = lines.join('\n') + '\n'
  if (code.length > MAX_CHARS) return undefined
  return instance.codeToTokens(code, {
    lang: language as BundledLanguage,
    theme: syntaxTheme.name!,
  }).grammarState
}

const EXTENSIONS: Record<string, string> = {
  ts: 'ts',
  tsx: 'tsx',
  js: 'js',
  jsx: 'jsx',
  mjs: 'js',
  cjs: 'js',
  json: 'json',
  css: 'css',
  scss: 'scss',
  html: 'html',
  md: 'md',
  mdx: 'mdx',
  py: 'python',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  sh: 'bash',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  sql: 'sql',
  tf: 'hcl',
  tfvars: 'hcl',
  hcl: 'hcl',
  xml: 'xml',
  proto: 'proto',
  graphql: 'graphql',
  dockerfile: 'dockerfile',
  ini: 'ini',
}

export function languageFromPath(path: string | undefined) {
  const extension = path?.split('.').pop()?.toLowerCase()
  return extension ? EXTENSIONS[extension] : undefined
}
