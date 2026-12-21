export type MatchRange = readonly [number, number]

export type MatchResult = {
  readonly score: number
  readonly ranges: readonly MatchRange[]
}

const isBoundary = (text: string, index: number) =>
  index === 0 || /[\s/_.-]/.test(text[index - 1]!)

/**
 * Case-insensitive subsequence match, preferring consecutive runs and word
 * boundaries. Returns null when `query` is not a subsequence of `text`.
 */
export function fuzzyMatch(query: string, text: string): MatchResult | null {
  const q = query.trim().toLowerCase()
  if (!q) return { score: 0, ranges: [] }
  const lower = text.toLowerCase()
  const exact = lower.indexOf(q)
  if (exact !== -1) {
    let score = q.length * 3 + 6
    if (isBoundary(text, exact)) score += 6
    score -= exact * 0.2
    score += (q.length / Math.max(text.length, 1)) * 2
    return { score, ranges: [[exact, exact + q.length]] }
  }
  const hits: number[] = []
  let qi = 0
  for (let i = 0; i < lower.length && qi < q.length; i++) {
    if (lower[i] === q[qi]) {
      hits.push(i)
      qi++
    }
  }
  if (qi < q.length) return null

  let score = 0
  for (let i = 0; i < hits.length; i++) {
    const at = hits[i]!
    if (i > 0 && at === hits[i - 1]! + 1) score += 3
    if (isBoundary(text, at)) score += 4
  }
  score -= hits[0]! * 0.2
  score += (q.length / Math.max(text.length, 1)) * 2

  const ranges: [number, number][] = []
  for (const at of hits) {
    const prev = ranges[ranges.length - 1]
    if (prev && prev[1] === at) prev[1] = at + 1
    else ranges.push([at, at + 1])
  }
  return { score, ranges }
}
