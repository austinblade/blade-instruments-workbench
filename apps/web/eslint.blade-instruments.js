// Blade Instruments standards for ESLint, shipped by the "standards" registry
// item from blade-instruments-ui. Reinstall it to update; don't edit.
// Use: export default defineConfig([globalIgnores([...]), ...bladeInstruments])
import { plugin as shadcn } from '@shadcn/lint'
import tsParser from '@typescript-eslint/parser'

// The standards are enforced in two halves.
//
// 1. The theme is the standard. scripts/build-tokens.ts resets Tailwind's
//    default scales and emits only what tokens/tokens.json declares, so p-10,
//    text-xl, rounded-md and bg-red-500 generate no CSS at all.
// 2. These rules fail on anything that slips round the theme. @shadcn/lint
//    compiles each class against src/styles/app.css (found via components.json),
//    so "unknown" means "not in our standards", not just "misspelled".
const note =
  'Standards live in blade-instruments-ui: tokens/tokens.json and the Foundations pages. ' +
  'If a value is genuinely missing, add a token there and reinstall the standards item; do not work round the theme.'

// Three standards no theme can express, because Tailwind builds them in:
// - white and black are colour names @shadcn/lint always accepts, but they have
//   no dark-theme twin (the same gap the sibling driver-ds repo closes this way);
// - border, ring, outline and divide widths are bare numbers, not theme keys,
//   and every line in this system is the 1px hairline;
// - arbitrary breakpoints (min-[400px]:, max-[...]:) are variants, which
//   no-arbitrary-values doesn't check. Selector variants like [&_a]: stay allowed.
const rawClass = (pattern, message) =>
  ['Literal', 'TemplateElement'].map((node) => ({
    selector: `${node}[${node === 'Literal' ? 'value' : 'value.raw'}=/${pattern}/]`,
    message,
  }))
const restricted = [
  'error',
  ...rawClass(
    '(^|[\\s:])(bg|text|border|ring|outline|fill|stroke|divide|decoration|from|via|to)-(white|black)\\b',
    '-white/-black have no dark-theme twin. Use a token: bg-paper, text-ink, border-rule.',
  ),
  ...rawClass(
    '(^|[\\s:])(border(-[xytrblse])?|ring|outline|divide-[xy])-([2-9]|[1-9]\\d+)\\b',
    'Borders and rules are always the 1px hairline: use border, ring, outline or divide-x/y with no width.',
  ),
  ...rawClass(
    '(^|[\\s:])(min|max)-\\[[^\\]]*\\]:',
    'Breakpoints are sm: md: lg: xl: only (tokens/tokens.json). If something does not fit at 320px, step it down below sm:.',
  ),
  // An icon is not a name: icon-only buttons (size="icon*") must be labelled.
  {
    selector:
      'JSXOpeningElement[name.name="Button"]:has(JSXAttribute[name.name="size"][value.value=/^icon/]):not(:has(JSXAttribute[name.name=/^aria-label/]))',
    message: 'An icon-only Button needs an aria-label (or aria-labelledby) that says what it does.',
  },
]

export const bladeInstruments = [
  // No opting out in place: eslint-disable comments are ignored (and reported,
  // which --max-warnings 0 turns into a failure). To change a standard, change
  // tokens/tokens.json or this file, where the change is reviewed.
  { linterOptions: { noInlineConfig: true } },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { shadcn },
    settings: { shadcn: { note } },
    rules: {
      // Off-scale spacing, type sizes, weights, radii, shadows, palette colours.
      'shadcn/no-unknown-classes': [
        'error',
        {
          message:
            '"{{className}}" is not in the Blade Instruments theme. Spacing is 0, px, 1, 2, 3, 4, 6, 8, 12, 16, 24 ' +
            '(4 to 96px), so use the nearest step. Widths and heights, and their min- and max- limits, are 1 to 96; frames are max-w-page, ' +
            'max-w-measure, max-w-column, max-w-lede, max-w-dialog, max-w-mark. Breakpoints are sm: md: lg: xl:. Type is the text-* styles ' +
            '(src/styles/blade-instruments/tokens.css), weights font-normal and font-medium, corners square, no shadows.',
        },
      ],
      // No escape hatch round the theme. Grid templates are composition, not a
      // value, so they may be written inline; their tracks still sit on the 4px grid.
      'shadcn/no-arbitrary-values': ['error', { allow: ['grid-cols-*'] }],
      'shadcn/no-raw-colors': ['error', { scanAllStrings: true }],
      'shadcn/no-inline-styles': 'error',
      'no-restricted-syntax': restricted,
    },
  },
]
