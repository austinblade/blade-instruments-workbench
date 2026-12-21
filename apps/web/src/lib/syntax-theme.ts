import { createCssVariablesTheme } from 'shiki'

// The one shiki theme, and it holds no colours: it is shiki's own
// css-variables theme over the `--code-*` variables the standards declare
// (src/styles/blade-instruments/index.css), the same one the docs' code blocks
// use. Every token's colour comes back as `var(--code-token-…)`, which
// `syntaxClass` turns into a `text-code-*` class, so highlighted code follows
// light and dark from a single render.
export const syntaxTheme = createCssVariablesTheme({
  name: 'blade',
  variablePrefix: '--code-',
  variableDefaults: {},
  fontStyle: true,
})

// Literal strings, so Tailwind sees every class it has to generate.
const ROLE_CLASS: Record<string, string> = {
  comment: 'text-code-comment',
  keyword: 'text-code-keyword',
  string: 'text-code-string',
  'string-expression': 'text-code-string-expression',
  constant: 'text-code-constant',
  function: 'text-code-function',
  parameter: 'text-code-parameter',
  punctuation: 'text-code-punctuation',
  link: 'text-code-link',
}

/**
 * The class for a token's colour and font style. Bold is `font-medium`, the
 * heaviest weight the system has.
 */
export function syntaxClass(color: string | undefined, fontStyle: number | undefined) {
  const role = color && /^var\(--code-token-([a-z-]+)\)$/.exec(color)?.[1]
  // FontStyle.NotSet is -1, which would read as every bit set.
  const bits = fontStyle && fontStyle > 0 ? fontStyle : 0
  return [
    role ? ROLE_CLASS[role] : undefined,
    bits & 1 ? 'italic' : undefined,
    bits & 2 ? 'font-medium' : undefined,
    bits & 4 ? 'underline' : undefined,
  ]
    .filter(Boolean)
    .join(' ')
}
