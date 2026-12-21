// The diff engine behind the diff view. Pure and synchronous: text in, a
// model of segments, changes, moves and in-line ranges out.
//
// Lines are aligned with patience anchors (lines unique on both sides) and
// Myers between them, which keeps a diff from latching onto `}` and blank
// lines. A slider pass then moves each pure insertion or deletion to the most
// readable of its equivalent positions — a new function reads as the whole
// function, not as `}` + blank + most of it. Moved blocks are found across
// changes, whitespace-insensitively, so re-indented code still reads as moved.
// Inside a change, lines are paired by similarity rather than by position, and
// each pair gets a token-level diff with the noise between edits merged away.

export type Range = [start: number, end: number]

export type LineMeta = {
  /** Character ranges that changed, for a line paired with its counterpart. */
  ranges?: Range[]
  /** The moved block this line belongs to. */
  move?: number
}

export type MoveBlock = {
  id: number
  oldStart: number
  oldEnd: number
  newStart: number
  newEnd: number
}

/** One row of a change in the side-by-side layout. */
export type ChangeRow = { old?: number; new?: number }

export type Change = {
  id: number
  oldStart: number
  oldEnd: number
  newStart: number
  newEnd: number
  rows: ChangeRow[]
}

export type Segment =
  { type: 'equal'; oldStart: number; newStart: number; length: number } | { type: 'change'; change: Change }

export type FileDiff = {
  old: string[]
  new: string[]
  /** Whether each side ends with a newline. */
  oldEol: boolean
  newEol: boolean
  segments: Segment[]
  changes: Change[]
  moves: MoveBlock[]
  oldMeta: LineMeta[]
  newMeta: LineMeta[]
  additions: number
  deletions: number
}

export type DiffOptions = { ignoreWhitespace?: boolean }

// ---------------------------------------------------------------------------
// Alignment

/** Past this many edits Myers gives up and calls the range one change. */
const MYERS_LIMIT = 2000

type Pairs = Array<[number, number]>

function align(a: number[], b: number[]): Pairs {
  const out: Pairs = []
  patience(a, 0, a.length, b, 0, b.length, out)
  return out
}

function patience(a: number[], aLo: number, aHi: number, b: number[], bLo: number, bHi: number, out: Pairs) {
  while (aLo < aHi && bLo < bHi && a[aLo] === b[bLo]) out.push([aLo++, bLo++])
  const tail: Pairs = []
  while (aHi > aLo && bHi > bLo && a[aHi - 1] === b[bHi - 1]) tail.push([--aHi, --bHi])

  if (aLo < aHi && bLo < bHi) {
    const anchors = uniqueAnchors(a, aLo, aHi, b, bLo, bHi)
    if (anchors.length === 0) {
      myers(a, aLo, aHi, b, bLo, bHi, out)
    } else {
      let pa = aLo
      let pb = bLo
      for (const [ia, ib] of anchors) {
        patience(a, pa, ia, b, pb, ib, out)
        out.push([ia, ib])
        pa = ia + 1
        pb = ib + 1
      }
      patience(a, pa, aHi, b, pb, bHi, out)
    }
  }

  for (let i = tail.length - 1; i >= 0; i--) out.push(tail[i])
}

/** Lines that occur exactly once on each side, longest increasing run. */
function uniqueAnchors(a: number[], aLo: number, aHi: number, b: number[], bLo: number, bHi: number): Pairs {
  const seen = new Map<number, { ca: number; cb: number; ib: number }>()
  for (let i = aLo; i < aHi; i++) {
    const entry = seen.get(a[i])
    if (entry) entry.ca++
    else seen.set(a[i], { ca: 1, cb: 0, ib: -1 })
  }
  for (let j = bLo; j < bHi; j++) {
    const entry = seen.get(b[j])
    if (entry) {
      entry.cb++
      entry.ib = j
    }
  }

  const candidates: Pairs = []
  for (let i = aLo; i < aHi; i++) {
    const entry = seen.get(a[i])!
    if (entry.ca === 1 && entry.cb === 1) candidates.push([i, entry.ib])
  }
  if (candidates.length === 0) return []

  // Longest increasing subsequence on the b side, by patience sorting.
  const tails: number[] = []
  const prev = new Int32Array(candidates.length).fill(-1)
  for (let k = 0; k < candidates.length; k++) {
    const value = candidates[k][1]
    let lo = 0
    let hi = tails.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (candidates[tails[mid]][1] < value) lo = mid + 1
      else hi = mid
    }
    if (lo > 0) prev[k] = tails[lo - 1]
    tails[lo] = k
  }
  const result: Pairs = []
  for (let k = tails[tails.length - 1]; k !== -1; k = prev[k]) result.push(candidates[k])
  return result.reverse()
}

function myers(a: number[], aLo: number, aHi: number, b: number[], bLo: number, bHi: number, out: Pairs) {
  const n = aHi - aLo
  const m = bHi - bLo
  const max = n + m
  const offset = max + 1
  const v = new Int32Array(2 * max + 3)
  // Each snapshot covers k in [-(d+1), d+1], so index with `k + d + 1`.
  const trace: Int32Array[] = []

  let found = false
  for (let d = 0; d <= max && d <= MYERS_LIMIT; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1
      let y = x - k
      while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
        x++
        y++
      }
      v[offset + k] = x
      if (x >= n && y >= m) {
        found = true
        break
      }
    }
    if (found) break
  }
  // Too different to be worth aligning: the whole range is one change.
  if (!found) return

  const matches: Pairs = []
  let x = n
  let y = m
  for (let d = trace.length - 1; d >= 0; d--) {
    const snapshot = trace[d]
    const at = (k: number) => snapshot[k + d + 1]
    const k = x - y
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1
    const prevX = d === 0 ? 0 : at(prevK)
    const prevY = d === 0 ? 0 : prevX - prevK
    while (x > prevX && y > prevY) {
      x--
      y--
      matches.push([aLo + x, bLo + y])
    }
    x = prevX
    y = prevY
  }
  for (let i = matches.length - 1; i >= 0; i--) out.push(matches[i])
}

// ---------------------------------------------------------------------------
// Slider

const indentOf = (line: string) => line.length - line.trimStart().length
const isBlank = (line: string | undefined) => line === undefined || line.trim() === ''

/**
 * A pure insertion or deletion can often sit in several equivalent places.
 * Score each one on readability: it should start after a blank line or the
 * start of the file, start with a line that is not blank, and end where a
 * blank line follows. Later positions win ties, as in git.
 */
function sliderScore(lines: string[], top: number, bottom: number) {
  let score = 0
  if (isBlank(lines[top - 1])) score += 2
  if (isBlank(lines[bottom])) score += 1
  if (!isBlank(lines[top])) score += 1
  let minIndent = Infinity
  for (let i = top; i < bottom; i++) if (!isBlank(lines[i])) minIndent = Math.min(minIndent, indentOf(lines[i]))
  const first = lines.slice(top, bottom).find((line) => !isBlank(line))
  if (first !== undefined && indentOf(first) > minIndent) score -= 2
  return score
}

function slide(changed: Uint8Array, keys: number[], lines: string[], other: Uint8Array) {
  const n = changed.length
  const otherEqual: number[] = []
  for (let i = 0; i < other.length; i++) if (!other[i]) otherEqual.push(i)

  let i = 0
  let changedBefore = 0
  while (i < n) {
    if (!changed[i]) {
      i++
      continue
    }
    const start = i
    while (i < n && changed[i]) i++
    const length = i - start
    const unchangedBefore = start - changedBefore

    // A group facing changes on the other side is half of a modification;
    // moving it would split the pair, so only pure ones slide.
    const lo = unchangedBefore === 0 ? 0 : otherEqual[unchangedBefore - 1] + 1
    const hi = unchangedBefore < otherEqual.length ? otherEqual[unchangedBefore] : other.length
    if (hi > lo) {
      changedBefore += length
      continue
    }

    changed.fill(0, start, i)
    let top = start
    let bottom = i
    while (top > 0 && !changed[top - 1] && keys[top - 1] === keys[bottom - 1] && (top < 2 || !changed[top - 2])) {
      top--
      bottom--
    }
    let best = top
    let bestScore = sliderScore(lines, top, bottom)
    while (bottom < n && !changed[bottom] && keys[bottom] === keys[top] && (bottom + 1 >= n || !changed[bottom + 1])) {
      top++
      bottom++
      const score = sliderScore(lines, top, bottom)
      if (score >= bestScore) {
        best = top
        bestScore = score
      }
    }
    changed.fill(1, best, best + length)
    changedBefore += length
    i = best + length
  }
}

// ---------------------------------------------------------------------------
// Similarity and in-line ranges

function bigrams(text: string) {
  const counts = new Map<string, number>()
  const trimmed = text.trim()
  for (let i = 0; i < trimmed.length - 1; i++) {
    const gram = trimmed.slice(i, i + 2)
    counts.set(gram, (counts.get(gram) ?? 0) + 1)
  }
  return { counts, size: Math.max(0, trimmed.length - 1), text: trimmed }
}

function similarity(a: ReturnType<typeof bigrams>, b: ReturnType<typeof bigrams>) {
  if (a.text === b.text) return 1
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const [gram, count] of a.counts) shared += Math.min(count, b.counts.get(gram) ?? 0)
  return (2 * shared) / (a.size + b.size)
}

const TOKEN = /\w+|\s+|[^\w\s]/g

function tokens(text: string) {
  return text.match(TOKEN) ?? []
}

/** Changed character ranges on each side of a pair of similar lines. */
function lineRanges(oldText: string, newText: string): [Range[], Range[]] {
  const oldTokens = tokens(oldText)
  const newTokens = tokens(newText)
  const ids = new Map<string, number>()
  const intern = (token: string) => {
    let id = ids.get(token)
    if (id === undefined) ids.set(token, (id = ids.size))
    return id
  }
  const a = oldTokens.map(intern)
  const b = newTokens.map(intern)
  const pairs = align(a, b)

  const oldChanged = new Uint8Array(a.length).fill(1)
  const newChanged = new Uint8Array(b.length).fill(1)
  for (const [i, j] of pairs) {
    oldChanged[i] = 0
    newChanged[j] = 0
  }

  // Merge the islands: a short equal run between two edits ("." or a single
  // space) makes three highlights out of what a reader sees as one.
  let p = 0
  while (p < pairs.length) {
    let q = p
    while (q + 1 < pairs.length && pairs[q + 1][0] === pairs[q][0] + 1 && pairs[q + 1][1] === pairs[q][1] + 1) q++
    const [ia, ib] = pairs[p]
    const [ja, jb] = pairs[q]
    const editBefore = (ia > 0 && oldChanged[ia - 1]) || (ib > 0 && newChanged[ib - 1])
    const editAfter = (ja + 1 < a.length && oldChanged[ja + 1]) || (jb + 1 < b.length && newChanged[jb + 1])
    let chars = 0
    for (let k = ia; k <= ja; k++) chars += oldTokens[k].length
    if (editBefore && editAfter && chars <= 2) {
      oldChanged.fill(1, ia, ja + 1)
      newChanged.fill(1, ib, jb + 1)
    }
    p = q + 1
  }

  const toRanges = (list: string[], changed: Uint8Array) => {
    const ranges: Range[] = []
    let offset = 0
    let total = 0
    for (let k = 0; k < list.length; k++) {
      const end = offset + list[k].length
      if (changed[k]) {
        total += list[k].trim().length
        const last = ranges[ranges.length - 1]
        if (last && last[1] === offset) last[1] = end
        else ranges.push([offset, end])
      }
      offset = end
    }
    return { ranges, share: total / Math.max(1, list.join('').trim().length) }
  }

  const before = toRanges(oldTokens, oldChanged)
  const after = toRanges(newTokens, newChanged)
  // A line that changed almost entirely is already said by its tint.
  if (before.share > 0.7 && after.share > 0.7) return [[], []]
  return [before.ranges, after.ranges]
}

// ---------------------------------------------------------------------------
// Assembly

export function splitLines(text: string) {
  if (text === '') return { lines: [] as string[], eol: true }
  const eol = text.endsWith('\n')
  const lines = (eol ? text.slice(0, -1) : text).split('\n')
  return { lines: lines.map((line) => line.replace(/\r$/, '')), eol }
}

export function joinLines(lines: string[], eol: boolean) {
  return lines.join('\n') + (eol && lines.length ? '\n' : '')
}

const normalize = (line: string) => line.replace(/\s+/g, ' ').trim()

export function computeDiff(
  oldText: string,
  newText: string,
  { ignoreWhitespace = false }: DiffOptions = {},
): FileDiff {
  const before = splitLines(oldText)
  const after = splitLines(newText)
  const oldLines = before.lines
  const newLines = after.lines

  const ids = new Map<string, number>()
  const key = (line: string, last: boolean, eol: boolean) => {
    // A missing final newline is a change to the last line, as in git.
    const text = (ignoreWhitespace ? normalize(line) : line) + (last && !eol ? '\0' : '')
    let id = ids.get(text)
    if (id === undefined) ids.set(text, (id = ids.size))
    return id
  }
  const a = oldLines.map((line, i) => key(line, i === oldLines.length - 1, before.eol))
  const b = newLines.map((line, i) => key(line, i === newLines.length - 1, after.eol))

  const deleted = new Uint8Array(a.length).fill(1)
  const inserted = new Uint8Array(b.length).fill(1)
  for (const [i, j] of align(a, b)) {
    deleted[i] = 0
    inserted[j] = 0
  }
  slide(inserted, b, newLines, deleted)
  slide(deleted, a, oldLines, inserted)

  const segments: Segment[] = []
  const changes: Change[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && !deleted[i] && !inserted[j]) {
      const oldStart = i
      const newStart = j
      while (i < a.length && j < b.length && !deleted[i] && !inserted[j]) {
        i++
        j++
      }
      segments.push({ type: 'equal', oldStart, newStart, length: i - oldStart })
    } else {
      const oldStart = i
      const newStart = j
      while (i < a.length && deleted[i]) i++
      while (j < b.length && inserted[j]) j++
      // Unreachable while both sides agree on their unchanged lines; kept so
      // a bug there cannot spin forever.
      if (i === oldStart && j === newStart) {
        if (i < a.length) i++
        if (j < b.length) j++
      }
      const change: Change = {
        id: changes.length,
        oldStart,
        oldEnd: i,
        newStart,
        newEnd: j,
        rows: [],
      }
      changes.push(change)
      segments.push({ type: 'change', change })
    }
  }

  const oldMeta: LineMeta[] = oldLines.map(() => ({}))
  const newMeta: LineMeta[] = newLines.map(() => ({}))
  const moves = findMoves(oldLines, newLines, changes, oldMeta, newMeta)

  for (const change of changes) {
    change.rows = pairRows(change, oldLines, newLines, oldMeta, newMeta)
  }

  let additions = 0
  let deletions = 0
  for (const change of changes) {
    additions += change.newEnd - change.newStart
    deletions += change.oldEnd - change.oldStart
  }

  return {
    old: oldLines,
    new: newLines,
    oldEol: before.eol,
    newEol: after.eol,
    segments,
    changes,
    moves,
    oldMeta,
    newMeta,
    additions,
    deletions,
  }
}

/** The shortest move worth calling one, in lines and in visible characters. */
const MOVE_MIN_LINES = 3
const MOVE_MIN_CHARS = 40

function findMoves(
  oldLines: string[],
  newLines: string[],
  changes: Change[],
  oldMeta: LineMeta[],
  newMeta: LineMeta[],
) {
  const moves: MoveBlock[] = []
  const insertedIn = new Int32Array(newLines.length).fill(-1)
  const byText = new Map<string, number[]>()
  for (const change of changes) {
    for (let j = change.newStart; j < change.newEnd; j++) {
      insertedIn[j] = change.id
      const text = normalize(newLines[j])
      if (!text) continue
      const list = byText.get(text)
      if (list) list.push(j)
      else byText.set(text, [j])
    }
  }

  for (const change of changes) {
    let p = change.oldStart
    while (p < change.oldEnd) {
      let bestStart = -1
      let bestLength = 0
      for (const q of byText.get(normalize(oldLines[p])) ?? []) {
        // Inside one change a whitespace-insensitive match is a re-indent,
        // not a move: the lines did not go anywhere.
        if (newMeta[q].move !== undefined || insertedIn[q] === change.id) continue
        let length = 0
        while (
          p + length < change.oldEnd &&
          q + length < newLines.length &&
          insertedIn[q + length] === insertedIn[q] &&
          newMeta[q + length].move === undefined &&
          normalize(oldLines[p + length]) === normalize(newLines[q + length])
        )
          length++
        if (length > bestLength) {
          bestLength = length
          bestStart = q
        }
      }
      let chars = 0
      for (let k = 0; k < bestLength; k++) chars += normalize(oldLines[p + k]).length
      if (bestLength >= MOVE_MIN_LINES && chars >= MOVE_MIN_CHARS) {
        const id = moves.length
        moves.push({
          id,
          oldStart: p,
          oldEnd: p + bestLength,
          newStart: bestStart,
          newEnd: bestStart + bestLength,
        })
        for (let k = 0; k < bestLength; k++) {
          oldMeta[p + k].move = id
          newMeta[bestStart + k].move = id
        }
        p += bestLength
      } else {
        p++
      }
    }
  }
  return moves
}

/** Past this many candidate pairs, a change is zipped by position instead. */
const PAIRING_LIMIT = 10_000
const PAIRING_THRESHOLD = 0.5

/**
 * Lay a change out as rows. Similar lines share a row and get in-line ranges;
 * what is left between two pairs is zipped by position, as GitHub does, so
 * an unrelated rewrite does not double in height.
 */
function pairRows(
  change: Change,
  oldLines: string[],
  newLines: string[],
  oldMeta: LineMeta[],
  newMeta: LineMeta[],
): ChangeRow[] {
  const k = change.oldEnd - change.oldStart
  const m = change.newEnd - change.newStart
  const pairs: Pairs = []

  if (k && m && k * m <= PAIRING_LIMIT) {
    const left = Array.from({ length: k }, (_, x) => bigrams(oldLines[change.oldStart + x]))
    const right = Array.from({ length: m }, (_, y) => bigrams(newLines[change.newStart + y]))
    const sim = (x: number, y: number) =>
      oldMeta[change.oldStart + x].move !== undefined || newMeta[change.newStart + y].move !== undefined
        ? 0
        : similarity(left[x], right[y])

    // Order-preserving alignment that maximises total similarity.
    const score = new Float64Array((k + 1) * (m + 1))
    const at = (x: number, y: number) => x * (m + 1) + y
    for (let x = 1; x <= k; x++) {
      for (let y = 1; y <= m; y++) {
        const s = sim(x - 1, y - 1)
        score[at(x, y)] = Math.max(
          score[at(x - 1, y)],
          score[at(x, y - 1)],
          s >= PAIRING_THRESHOLD ? score[at(x - 1, y - 1)] + s : -1,
        )
      }
    }
    let x = k
    let y = m
    while (x > 0 && y > 0) {
      const s = sim(x - 1, y - 1)
      if (s >= PAIRING_THRESHOLD && score[at(x, y)] === score[at(x - 1, y - 1)] + s) {
        pairs.push([change.oldStart + x - 1, change.newStart + y - 1])
        x--
        y--
      } else if (score[at(x, y)] === score[at(x - 1, y)]) x--
      else y--
    }
    pairs.reverse()
  }

  for (const [p, q] of pairs) {
    const [oldRanges, newRanges] = lineRanges(oldLines[p], newLines[q])
    if (oldRanges.length) oldMeta[p].ranges = oldRanges
    if (newRanges.length) newMeta[q].ranges = newRanges
  }

  const rows: ChangeRow[] = []
  let p = change.oldStart
  let q = change.newStart
  const zip = (pEnd: number, qEnd: number) => {
    while (p < pEnd || q < qEnd) {
      rows.push({
        old: p < pEnd ? p++ : undefined,
        new: q < qEnd ? q++ : undefined,
      })
    }
  }
  for (const [pp, qq] of pairs) {
    zip(pp, qq)
    rows.push({ old: p++, new: q++ })
  }
  zip(change.oldEnd, change.newEnd)
  return rows
}

/**
 * Fold one change into one side: `accept` writes the new lines into the old
 * text, `reject` writes the old lines back into the new one. Either way the
 * change disappears from the next diff.
 */
export function applyChange(diff: FileDiff, change: Change, action: 'accept' | 'reject') {
  const oldText = joinLines(diff.old, diff.oldEol)
  const newText = joinLines(diff.new, diff.newEol)
  const atEnd = change.oldEnd === diff.old.length && change.newEnd === diff.new.length

  if (action === 'accept') {
    const lines = [
      ...diff.old.slice(0, change.oldStart),
      ...diff.new.slice(change.newStart, change.newEnd),
      ...diff.old.slice(change.oldEnd),
    ]
    return {
      oldText: joinLines(lines, atEnd ? diff.newEol : diff.oldEol),
      newText,
    }
  }
  const lines = [
    ...diff.new.slice(0, change.newStart),
    ...diff.old.slice(change.oldStart, change.oldEnd),
    ...diff.new.slice(change.newEnd),
  ]
  return {
    oldText,
    newText: joinLines(lines, atEnd ? diff.oldEol : diff.newEol),
  }
}

/**
 * Replace a change's new lines with `lines` — an edit made during review.
 * With `accept`, the edit is also written into the old text, so the change
 * leaves the diff as accepted; without, it stays a change against the old.
 */
export function applyEdit(
  diff: FileDiff,
  change: Change,
  lines: string[],
  { accept = false }: { accept?: boolean } = {},
) {
  const atEnd = change.oldEnd === diff.old.length && change.newEnd === diff.new.length
  const next = [...diff.new.slice(0, change.newStart), ...lines, ...diff.new.slice(change.newEnd)]
  const newText = joinLines(next, diff.newEol)
  if (!accept) return { oldText: joinLines(diff.old, diff.oldEol), newText }
  const old = [...diff.old.slice(0, change.oldStart), ...lines, ...diff.old.slice(change.oldEnd)]
  return {
    oldText: joinLines(old, atEnd ? diff.newEol : diff.oldEol),
    newText,
  }
}
